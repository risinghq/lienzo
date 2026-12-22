import { isNode, type Node } from "./estree.ts";

// A value the source can state outright.
export type Literal = string | number | boolean;

// `{...} satisfies Story`, `({...})` and `{...} as const` all hold the value.
const WRAPPERS = ["TSSatisfiesExpression", "TSAsExpression", "ParenthesizedExpression"];

export function unwrapped(node: Node): Node {
  if (WRAPPERS.includes(node.type) && isNode(node.expression)) return unwrapped(node.expression);

  return node;
}

export function literalOf(node: Node): Literal | null {
  const value = unwrapped(node);

  if (value.type === "UnaryExpression" && value.operator === "-" && isNode(value.argument)) {
    const inner = literalOf(value.argument);
    return typeof inner === "number" ? -inner : null;
  }
  if (value.type === "TemplateLiteral") {
    const quasis = value.quasis as { value: { cooked: string | null } }[];
    return quasis.length === 1 ? (quasis[0]?.value.cooked ?? null) : null;
  }
  if (value.type !== "Literal") return null;
  if (typeof value.value === "number" && !Number.isFinite(value.value)) return null;

  return ["string", "number", "boolean"].includes(typeof value.value)
    ? (value.value as Literal)
    : null;
}

// The name a non-computed key states: `label`, `"label"` or `2`.
export function nameOf(key: unknown): string | undefined {
  if (!isNode(key)) return undefined;
  if (key.type === "Identifier") return key.name as string;
  if (key.type === "Literal" && ["string", "number"].includes(typeof key.value)) {
    return String(key.value);
  }

  return undefined;
}

export function keyOf(property: Node): string | undefined {
  return property.type === "Property" && !property.computed ? nameOf(property.key) : undefined;
}

// What an object expression holds under a key.
export function entryOf(object: Node | undefined, key: string): Node | undefined {
  if (object?.type !== "ObjectExpression") return undefined;
  const found = (object.properties as Node[]).findLast((property) => keyOf(property) === key);

  return found && isNode(found.value) ? unwrapped(found.value) : undefined;
}

// A JSON string, number or boolean, as a command takes a value.
export function parseLiteral(text: string): Literal {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${text} is not JSON; a string needs its quotes`);
  }

  if (!["string", "number", "boolean"].includes(typeof value)) {
    throw new Error(`${text} is not a JSON string, number or boolean`);
  }

  return value as Literal;
}
