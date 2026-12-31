import { parseSync } from "oxc-parser";
import { defaultImportsOf, isNode, memberOf, type Node } from "../estree.ts";
import { imageTagsOf, type ImageTag } from "../image-tag.ts";
import type { Attribute, Element, Span } from "../language.ts";
import { namesIn } from "../names.ts";
import { isBlank, keysRead, stringsIn, stringsOf, type Named, type Piece } from "../pieces.ts";
import type { Region } from "../region.ts";
import { boundUnder, givenBy } from "../scope.ts";

// A string the source states outright: "a b", {"a b"} or {`a b`}.
function literal(value: Node): string | undefined {
  if (value.type === "Literal") {
    return typeof value.value === "string" ? value.value : undefined;
  }

  if (value.type !== "JSXExpressionContainer" || !isNode(value.expression)) return undefined;

  const inner = value.expression;
  if (inner.type === "Literal") return literal(inner);
  if (inner.type !== "TemplateLiteral") return undefined;

  const quasis = inner.quasis as { value: { cooked: string | null } }[];
  const interpolated = (inner.expressions as unknown[]).length > 0;
  return interpolated ? undefined : (quasis[0]?.value.cooked ?? undefined);
}

const CLASS_HELPERS = new Set(["cn", "clsx", "cx", "classNames", "twMerge"]);

function helperStrings(value: Node): Span[] | undefined {
  if (value.type !== "JSXExpressionContainer" || !isNode(value.expression)) return undefined;

  const call = value.expression;
  if (call.type !== "CallExpression" || !isNode(call.callee)) return undefined;
  if (call.callee.type !== "Identifier" || !CLASS_HELPERS.has(call.callee.name as string)) {
    return undefined;
  }

  return (call.arguments as Node[])
    .filter((argument) => argument.type === "Literal" && typeof argument.value === "string")
    .map(({ start, end, value: text }) => ({ start, end, value: text as string }));
}

function member(value: Node) {
  if (value.type !== "JSXExpressionContainer" || !isNode(value.expression)) return undefined;

  return memberOf(value.expression);
}

function attribute(node: Node): Attribute | undefined {
  if (node.type !== "JSXAttribute" || !isNode(node.name)) return undefined;
  if (node.name.type !== "JSXIdentifier") return undefined;

  const whole = { name: node.name.name as string, start: node.start, end: node.end };
  if (!isNode(node.value)) return whole;

  const { start, end } = node.value;
  return {
    ...whole,
    value: {
      start,
      end,
      literal: literal(node.value),
      member: member(node.value),
      strings: helperStrings(node.value),
    },
  };
}

type Texts = { pieces: Piece[]; expressions: Node[] };

// The text of a list of nodes. A fragment's is that of the element around it.
function textsOf(nodes: Node[]): Texts {
  const pieces: Piece[] = [];
  const expressions: Node[] = [];

  for (const node of nodes) {
    if (node.type === "JSXFragment") {
      const held = textsOf(node.children as Node[]);
      pieces.push(...held.pieces);
      expressions.push(...held.expressions);
    } else if (node.type === "JSXText") {
      const { start, end } = node;
      const value = node.value as string;
      if (!isBlank(value)) pieces.push({ start, end, value, form: "markup" });
    } else if (node.type === "JSXExpressionContainer" && isNode(node.expression)) {
      expressions.push(node.expression);
      pieces.push(...stringsOf(node.expression));
    }
  }

  return { pieces, expressions };
}

// Nodes whose children are a list of siblings, and the key of that list.
// `AstroRoot` is the top level of an Astro template.
const LISTS: Record<string, string> = {
  JSXElement: "children",
  JSXFragment: "children",
  AstroRoot: "body",
};

const isMarkup = (node: Node) => node.type in LISTS;

function element(
  source: string,
  node: Node,
  container?: number,
  region?: Region,
): Element | undefined {
  const opening = node.openingElement;
  if (!isNode(opening) || !isNode(opening.name)) return undefined;

  const tag = opening.name;
  const name = source.slice(tag.start, tag.end);
  const parts = opening.attributes as Node[];
  const types = isNode(opening.typeArguments) ? opening.typeArguments : tag;

  const closing = node.closingElement;
  const children = node.children as Node[];
  const onlyText = isNode(closing) && children.every((child) => child.type === "JSXText");
  const texts = textsOf(children);

  return {
    name,
    start: opening.start,
    nameEnd: tag.end,
    end: node.end,
    attributesEnd: (parts.at(-1) ?? types).end,
    container,
    region,
    reads: () => namesIn([node]),
    binds: () => boundUnder(node),
    // React and Solid both read a lowercase tag as a DOM element.
    host: tag.type === "JSXIdentifier" && /^[a-z]/.test(name),
    attributes: parts.flatMap((part) => attribute(part) ?? []),
    spread: parts.some((part) => part.type === "JSXSpreadAttribute"),
    text: onlyText ? { start: opening.end, end: closing.start } : undefined,
    pieces: texts.pieces,
    keys: () => new Set(texts.expressions.flatMap(keysRead)),
  };
}

function parse(file: string, source: string): Node {
  const { program, errors } = parseSync(file, source);

  const first = errors[0];
  if (first) throw new Error(`${file}: ${first.message}`);

  return program as unknown as Node;
}

// Every JSX element under the node, in source order. `images` holds the names
// the file gives to a framework's image component.
export function elementsOf(
  source: string,
  root: Node,
  images: Map<string, ImageTag> = new Map(),
): Element[] {
  const found: Element[] = [];
  const containers = new Map<Node, number>();
  let lists = 0;

  // `holder` is the code between the markup above and this node: an expression
  // among the children, an attribute, or a statement of the file. `given` is
  // what the functions and blocks of that code bind.
  function visit(node: Node, region?: Region, holder?: Node, given: string[] = []) {
    let inside = region;

    const key = LISTS[node.type];
    if (key) {
      // Markup that is no child of other markup is a value in code.
      if (!containers.has(node)) {
        inside = {
          within: region,
          names: () => namesIn(holder ? [holder] : [], isMarkup),
          binds: () => new Set(given),
        };
      }
      const list = lists++;
      for (const child of node[key] as Node[]) containers.set(child, list);
    }

    if (node.type === "JSXElement") {
      const read = element(source, node, containers.get(node), inside);
      if (read) found.push({ ...read, image: images.get(read.name) });
    }

    const own = givenBy(node);
    const known = key ? [] : own.length > 0 ? [...given, ...own] : given;

    for (const value of Object.values(node)) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (!isNode(child)) continue;
        const holds =
          containers.has(child) || child.type === "JSXAttribute" || node.type === "Program";
        visit(child, inside, holds ? child : holder, known);
      }
    }
  }
  visit(root);

  return found;
}

// Every JSX element in the file, in source order. Throws on a syntax error.
export function elements(file: string, source: string): Element[] {
  const program = parse(file, source);

  return elementsOf(source, program, imageTagsOf(program));
}

export function strings(file: string, source: string): Named[] {
  return stringsIn(parse(file, source));
}

export function defaultImports(file: string, source: string): Map<string, string> {
  return defaultImportsOf(parse(file, source));
}
