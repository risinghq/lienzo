import { childrenOf, isNode, walk, type Node } from "./estree.ts";
import { keyOf, literalOf, nameOf, unwrapped } from "./literal.ts";

// A run of text the source states, and the offsets a new one overwrites.
// `markup` is text between tags; `string` is a literal in code, quotes
// included; `attribute` is an attribute's value, quotes or braces included.
export type Piece = {
  start: number;
  end: number;
  value: string;
  form: "markup" | "string" | "attribute";
};

// A piece, and the name the code reads it by. An item of a list has none.
// `path` holds the names around it and its own, outermost first.
export type Named = Piece & { key?: string; path: string[] };

export const isBlank = (text: string) => text.trim() === "";

// Text as a page shows it: spaces and new lines count as one space.
export const flat = (text: string) => text.trim().replace(/\s+/g, " ");

// The strings an expression can give: itself, either arm of a condition, and
// the sides of `??`, `||` and `&&` that can be its value.
export function stringsOf(expression: Node): Piece[] {
  const node = unwrapped(expression);

  if (node.type === "ConditionalExpression") {
    return [node.consequent, node.alternate].flatMap((arm) => stringsOf(arm as Node));
  }
  if (node.type === "LogicalExpression") {
    const sides = node.operator === "&&" ? [node.right] : [node.left, node.right];
    return sides.flatMap((side) => stringsOf(side as Node));
  }

  const value = literalOf(node);
  if (typeof value !== "string" || isBlank(value)) return [];

  return [{ start: node.start, end: node.end, value, form: "string" }];
}

// Every name an expression reads its value by. A string among them, as in
// `t("home.title")`, counts whole and by its last part.
export function keysRead(expression: Node): string[] {
  const names: string[] = [];
  walk(expression, (node) => {
    if (node.type === "Identifier") names.push(node.name as string);
    if (node.type === "Literal" && typeof node.value === "string") {
      names.push(node.value, node.value.split(".").at(-1)!);
    }
  });

  return names;
}

// The name a node gives, and the values it holds under it.
function holding(node: Node): { key?: string; values: unknown[] } {
  switch (node.type) {
    case "Property":
      return { key: keyOf(node), values: [node.value] };
    case "VariableDeclarator":
      return { key: nameOf(node.id), values: [node.init] };
    case "AssignmentPattern":
      return { key: nameOf(node.left), values: [node.right] };
    case "ArrayExpression":
      return { values: node.elements as unknown[] };
    default:
      return { values: [] };
  }
}

// The strings that code gives a name, or puts in a list.
export function stringsIn(node: Node, around: string[] = []): Named[] {
  const { key, values } = holding(node);
  const path = key === undefined ? around : [...around, key];
  const own = values.filter(isNode).flatMap(stringsOf);

  return [
    ...own.map((piece) => ({ ...piece, key, path })),
    ...childrenOf(node).flatMap((child) => stringsIn(child, path)),
  ];
}

// The pieces moved by an offset, for code read apart from its file.
export const shifted = <T extends Piece>(pieces: T[], by: number): T[] =>
  pieces.map((piece) => ({ ...piece, start: piece.start + by, end: piece.end + by }));
