import { parseSync } from "oxc-parser";
import { defaultImportsOf, isNode, memberOf, walk, type Node } from "../estree.ts";
import type { Attribute, Element, Span } from "../language.ts";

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

// Nodes whose children are a list of siblings, and the key of that list.
// `AstroRoot` is the top level of an Astro template.
const LISTS: Record<string, string> = {
  JSXElement: "children",
  JSXFragment: "children",
  AstroRoot: "body",
};

function element(source: string, node: Node, container?: number): Element | undefined {
  const opening = node.openingElement;
  if (!isNode(opening) || !isNode(opening.name)) return undefined;

  const tag = opening.name;
  const name = source.slice(tag.start, tag.end);
  const parts = opening.attributes as Node[];
  const types = isNode(opening.typeArguments) ? opening.typeArguments : tag;

  const closing = node.closingElement;
  const children = node.children as Node[];
  const onlyText = isNode(closing) && children.every((child) => child.type === "JSXText");

  return {
    name,
    start: opening.start,
    nameEnd: tag.end,
    end: node.end,
    attributesEnd: (parts.at(-1) ?? types).end,
    container,
    // React and Solid both read a lowercase tag as a DOM element.
    host: tag.type === "JSXIdentifier" && /^[a-z]/.test(name),
    attributes: parts.flatMap((part) => attribute(part) ?? []),
    spread: parts.some((part) => part.type === "JSXSpreadAttribute"),
    text: onlyText ? { start: opening.end, end: closing.start } : undefined,
  };
}

function parse(file: string, source: string): Node {
  const { program, errors } = parseSync(file, source);

  const first = errors[0];
  if (first) throw new Error(`${file}: ${first.message}`);

  return program as unknown as Node;
}

// Every JSX element under the node, in source order.
export function elementsOf(source: string, root: Node): Element[] {
  const found: Element[] = [];
  const containers = new Map<Node, number>();
  let lists = 0;

  walk(root, (node) => {
    const key = LISTS[node.type];
    if (key) {
      const list = lists++;
      for (const child of node[key] as Node[]) containers.set(child, list);
    }

    if (node.type !== "JSXElement") return;

    const read = element(source, node, containers.get(node));
    if (read) found.push(read);
  });

  return found;
}

// Every JSX element in the file, in source order. Throws on a syntax error.
export function elements(file: string, source: string): Element[] {
  return elementsOf(source, parse(file, source));
}

export function defaultImports(file: string, source: string): Map<string, string> {
  return defaultImportsOf(parse(file, source));
}
