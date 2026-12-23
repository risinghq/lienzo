import MagicString from "magic-string";
import { parseSync } from "oxc-parser";
import { isNode, walk, type Node } from "../estree.ts";
import { literalOf, type Literal } from "../literal.ts";
import { offsetOf, type Location } from "../location.ts";
import type { Patch } from "../patch.ts";
import { refuse, type Refusal } from "../refusal.ts";

// A prop as a component's tag writes it. `value` is null when code computes it.
type Prop = { name: string; value: Literal | null; node: Node };

export type Usage = { ok: true; name: string; props: Prop[]; end: number };

const NAME = /^[A-Za-z_$][\w$-]*$/;

// JSX reads an entity in a quoted value and knows no escapes, so a string with
// one of these goes in braces.
const NEEDS_BRACES = /["&\\\n\r]/;

function valueOf(attribute: Node): Literal | null {
  if (!isNode(attribute.value)) return true;
  if (attribute.value.type !== "JSXExpressionContainer") return literalOf(attribute.value);

  return isNode(attribute.value.expression) ? literalOf(attribute.value.expression) : null;
}

function propOf(node: Node): Prop[] {
  if (node.type !== "JSXAttribute" || !isNode(node.name)) return [];
  if (node.name.type !== "JSXIdentifier") return [];

  return [{ name: node.name.name as string, value: valueOf(node), node }];
}

// The component tag that starts at a location.
export function usageAt(source: string, at: Location): Usage | Refusal {
  if (!/\.[jt]sx$/.test(at.file)) return refuse(`${at.file} is not a JSX file`);

  const { program, errors } = parseSync(at.file, source);
  const first = errors[0];
  if (first) throw new Error(`${at.file}: ${first.message}`);

  const offset = offsetOf(source, at);
  let opening: Node | undefined;
  walk(program as unknown as Node, (node) => {
    if (node.type === "JSXOpeningElement" && node.start === offset) opening = node;
  });

  const tag = opening?.name;
  if (!opening || !isNode(tag)) {
    return refuse(`no element starts at ${at.line}:${at.column}; the file changed`);
  }

  const name = source.slice(tag.start, tag.end);
  if (tag.type === "JSXIdentifier" && /^[a-z]/.test(name)) {
    return refuse(`<${name}> is an element, not a component`);
  }

  const parts = opening.attributes as Node[];
  const types = isNode(opening.typeArguments) ? opening.typeArguments : tag;

  return { ok: true, name, props: parts.flatMap(propOf), end: (parts.at(-1) ?? types).end };
}

function textOf(value: Literal): string {
  if (typeof value !== "string") return `{${value}}`;

  return NEEDS_BRACES.test(value) ? `{${JSON.stringify(value)}}` : `"${value}"`;
}

export const attributeOf = (name: string, value: Literal): string =>
  value === true ? name : `${name}=${textOf(value)}`;

// Sets a prop of a component to a literal, or takes it out. A new prop goes
// last, so it overrides any spread before it.
export function patchUsage(
  source: string,
  at: Location,
  name: string,
  value: Literal | undefined,
): Patch {
  if (!NAME.test(name)) return refuse(`"${name}" is not a prop name`);

  const usage = usageAt(source, at);
  if (!usage.ok) return usage;

  const prop = usage.props.findLast((candidate) => candidate.name === name);
  const out = new MagicString(source);

  if (prop?.value === null) return refuse(`${name} of <${usage.name}> is computed, not a literal`);

  if (value === undefined) {
    if (!prop) return { ok: true, code: source };
    const before = source.slice(0, prop.node.start).trimEnd().length;
    out.remove(before, prop.node.end);
  } else {
    const written = attributeOf(name, value);
    if (prop) out.overwrite(prop.node.start, prop.node.end, written);
    else out.appendLeft(usage.end, ` ${written}`);
  }

  return { ok: true, code: out.toString() };
}
