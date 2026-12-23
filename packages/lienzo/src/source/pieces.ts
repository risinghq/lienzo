import { isNode, walk, type Node } from "./estree.ts";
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
export type Named = Piece & { key?: string };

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

const named = (key: string | undefined, value: unknown): Named[] =>
  isNode(value) ? stringsOf(value).map((piece) => ({ ...piece, key })) : [];

// The strings that code gives a name, or puts in a list.
export function stringsIn(program: Node): Named[] {
  const found: Named[] = [];
  walk(program, (node) => {
    if (node.type === "Property") found.push(...named(keyOf(node), node.value));
    if (node.type === "VariableDeclarator") found.push(...named(nameOf(node.id), node.init));
    if (node.type === "AssignmentPattern") found.push(...named(nameOf(node.left), node.right));
    if (node.type === "ArrayExpression") {
      for (const item of node.elements as unknown[]) found.push(...named(undefined, item));
    }
  });

  return found;
}

// The pieces moved by an offset, for code read apart from its file.
export const shifted = <T extends Piece>(pieces: T[], by: number): T[] =>
  pieces.map((piece) => ({ ...piece, start: piece.start + by, end: piece.end + by }));
