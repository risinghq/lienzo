import { parseSync } from "oxc-parser";

// `{styles.card}` or `{styles["card"]}`: one member of one object.
export type Member = { object: string; property: string };

export type Attribute = {
  name: string;

  // Offsets of the value, quotes or braces included. Absent for `<a disabled>`.
  value?: { start: number; end: number; literal?: string; member?: Member };
};

export type Element = {
  name: string;

  // Offset of `<`, and of the end of the tag name.
  start: number;
  nameEnd: number;

  // A DOM element, as opposed to a component.
  host: boolean;

  attributes: Attribute[];
  spread: boolean;

  // The span between the tags when it holds nothing but text. Absent for a
  // self-closing tag and for children that are elements or expressions.
  text?: { start: number; end: number };
};

type Node = { type: string; start: number; end: number; [key: string]: unknown };

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && "type" in value;
}

function walk(node: Node, visit: (node: Node) => void) {
  visit(node);

  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) walk(item, visit);
    } else if (isNode(value)) {
      walk(value, visit);
    }
  }
}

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

function member(value: Node): Member | undefined {
  if (value.type !== "JSXExpressionContainer" || !isNode(value.expression)) return undefined;

  const inner = value.expression;
  if (inner.type !== "MemberExpression") return undefined;
  if (!isNode(inner.object) || inner.object.type !== "Identifier") return undefined;

  const object = inner.object.name as string;
  const key = inner.property;
  if (!isNode(key)) return undefined;

  if (!inner.computed && key.type === "Identifier") return { object, property: key.name as string };
  if (inner.computed && key.type === "Literal" && typeof key.value === "string") {
    return { object, property: key.value };
  }

  return undefined;
}

function attribute(node: Node): Attribute | undefined {
  if (node.type !== "JSXAttribute" || !isNode(node.name)) return undefined;
  if (node.name.type !== "JSXIdentifier") return undefined;

  const name = node.name.name as string;
  if (!isNode(node.value)) return { name };

  const { start, end } = node.value;
  return { name, value: { start, end, literal: literal(node.value), member: member(node.value) } };
}

function element(source: string, node: Node): Element | undefined {
  const opening = node.openingElement;
  if (!isNode(opening) || !isNode(opening.name)) return undefined;

  const tag = opening.name;
  const name = source.slice(tag.start, tag.end);
  const parts = opening.attributes as Node[];

  const closing = node.closingElement;
  const children = node.children as Node[];
  const onlyText = isNode(closing) && children.every((child) => child.type === "JSXText");

  return {
    name,
    start: opening.start,
    nameEnd: tag.end,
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

// Every JSX element in the file, in source order. Throws on a syntax error.
export function elements(file: string, source: string): Element[] {
  const found: Element[] = [];

  walk(parse(file, source), (node) => {
    if (node.type !== "JSXElement") return;

    const read = element(source, node);
    if (read) found.push(read);
  });

  return found;
}

// What each default import names: `import styles from "./a.module.css"` maps
// `styles` to `./a.module.css`. Throws on a syntax error.
export function defaultImports(file: string, source: string): Map<string, string> {
  const found = new Map<string, string>();
  const program = parse(file, source);

  for (const statement of program.body as Node[]) {
    if (statement.type !== "ImportDeclaration" || !isNode(statement.source)) continue;

    for (const specifier of statement.specifiers as Node[]) {
      if (specifier.type !== "ImportDefaultSpecifier" || !isNode(specifier.local)) continue;
      found.set(specifier.local.name as string, statement.source.value as string);
    }
  }

  return found;
}

export type Position = { line: number; column: number };

// Lines and columns count from 1, columns in UTF-16 units, as editors do.
export function positionOf(source: string, offset: number): Position {
  const before = source.slice(0, offset);
  const line = before.split("\n").length;

  return { line, column: offset - before.lastIndexOf("\n") };
}

export function offsetOf(source: string, at: Position): number {
  const lines = source.split("\n");

  let offset = 0;
  for (let index = 0; index < at.line - 1; index++) {
    offset += (lines[index]?.length ?? 0) + 1;
  }

  return offset + at.column - 1;
}
