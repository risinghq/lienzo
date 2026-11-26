import MagicString from "magic-string";
import { parseSync } from "oxc-parser";
import type { ArgData } from "../protocol.ts";
import { isNode, type Node } from "./estree.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";

export type Arg = NonNullable<ArgData["value"]>;

type Found = { ok: true; args: Node; entries: (ArgData & { node: Node })[] } | Refusal;

const SCRIPT = /\.[cm]?[jt]sx?$/;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

// `{...} satisfies Story`, `({...})` and `{...} as Story` all hold the object.
function unwrapped(node: Node): Node {
  const wrappers = ["TSSatisfiesExpression", "TSAsExpression", "ParenthesizedExpression"];
  if (wrappers.includes(node.type) && isNode(node.expression)) return unwrapped(node.expression);

  return node;
}

// The name a non-computed key states: `label` or `"label"`.
function nameOf(key: unknown): string | undefined {
  if (!isNode(key)) return undefined;
  if (key.type === "Identifier") return key.name as string;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;

  return undefined;
}

function keyOf(property: Node): string | undefined {
  return property.type === "Property" && !property.computed ? nameOf(property.key) : undefined;
}

// `meta.story({...})`, the call that declares a CSF 4 story.
function storyCall(node: Node): Node | undefined {
  if (node.type !== "CallExpression" || !isNode(node.callee)) return undefined;

  const { callee } = node;
  const story =
    callee.type === "MemberExpression" && !callee.computed && nameOf(callee.property) === "story";
  const [first] = node.arguments as Node[];

  return story && first ? unwrapped(first) : undefined;
}

function literalOf(node: Node): Arg | null {
  const value = unwrapped(node);
  if (value.type !== "Literal") return null;
  if (typeof value.value === "number" && !Number.isFinite(value.value)) return null;

  return ["string", "number", "boolean"].includes(typeof value.value) ? (value.value as Arg) : null;
}

// The object a story export declares: CSF 3's `export const Name = {...}`, or
// CSF 4's `export const Name = meta.story({...})`.
function storyObject(program: Node, name: string): Node | undefined {
  for (const statement of program.body as Node[]) {
    if (statement.type !== "ExportNamedDeclaration" || !isNode(statement.declaration)) continue;

    for (const declarator of (statement.declaration.declarations ?? []) as Node[]) {
      if (!isNode(declarator.id) || declarator.id.name !== name || !isNode(declarator.init))
        continue;

      const init = unwrapped(declarator.init);

      return init.type === "ObjectExpression" ? init : storyCall(init);
    }
  }

  return undefined;
}

function found(source: string, file: string, story: string): Found {
  if (!SCRIPT.test(file)) return refuse(`${file} is not a JavaScript or TypeScript stories file`);

  const { program, errors } = parseSync(file, source);
  const first = errors[0];
  if (first) throw new Error(`${file}: ${first.message}`);

  const object = storyObject(program as unknown as Node, story);
  if (!object) return refuse(`${file} exports no story ${story} declared as an object`);
  if (object.type !== "ObjectExpression")
    return refuse(`story ${story} is not declared as an object`);

  const property = (object.properties as Node[]).find((candidate) => keyOf(candidate) === "args");
  if (!property || !isNode(property.value)) return refuse(`story ${story} declares no args`);

  const args = unwrapped(property.value);
  if (args.type !== "ObjectExpression") return refuse(`the args of story ${story} are computed`);

  const entries = (args.properties as Node[]).flatMap((node) => {
    const name = keyOf(node);
    return name === undefined || !isNode(node.value)
      ? []
      : [{ name, value: literalOf(node.value), node }];
  });

  return { ok: true, args, entries };
}

// The args a story states in its own `args` object, in source order.
export function storyArgs(source: string, file: string, story: string): ArgData[] | Refusal {
  const args = found(source, file, story);
  if (!args.ok) return args;

  return args.entries.map(({ name, value }) => ({ name, value }));
}

// The value as source: a string keeps the quote the old one used.
function sourceOf(value: Arg, old: string | undefined): string {
  if (typeof value !== "string") return String(value);
  if (!old?.startsWith("'")) return JSON.stringify(value);

  return `'${JSON.stringify(value).slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'")}'`;
}

// Sets one arg of a story to a literal. A new arg goes last, so it overrides
// any spread before it.
export function patchArg(
  source: string,
  file: string,
  story: string,
  name: string,
  value: Arg,
): Patch {
  const args = found(source, file, story);
  if (!args.ok) return args;

  const out = new MagicString(source);
  const entry = args.entries.findLast((candidate) => candidate.name === name);

  if (entry) {
    if (entry.value === null) return refuse(`the arg ${name} of story ${story} is computed`);

    const node = entry.node.value as Node;
    out.overwrite(node.start, node.end, sourceOf(value, source.slice(node.start, node.end)));
    return { ok: true, code: out.toString() };
  }

  const key = IDENTIFIER.test(name) ? name : JSON.stringify(name);
  const added = `${key}: ${sourceOf(value, undefined)}`;
  const last = (args.args.properties as Node[]).at(-1);

  if (!last) {
    out.overwrite(args.args.start, args.args.end, `{ ${added} }`);
    return { ok: true, code: out.toString() };
  }

  // A trailing comma stays trailing, after the new arg.
  const comma = /^\s*,/.exec(source.slice(last.end, args.args.end));
  const end = comma ? last.end + comma[0].length : last.end;

  // An object written one property per line gets the new one on its own line.
  const indent = /\n([ \t]*)$/.exec(source.slice(args.args.start, last.start))?.[1];
  const text = indent === undefined ? ` ${added}` : `\n${indent}${added}`;

  out.appendLeft(end, comma ? `${text},` : `,${text}`);

  return { ok: true, code: out.toString() };
}
