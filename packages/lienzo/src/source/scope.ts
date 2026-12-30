import { isNode, walk, type Node } from "./estree.ts";

const FUNCTIONS = ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"];

const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isNode) : []);

// The names a pattern binds: `{ id, ...rest }` binds `id` and `rest`.
export function boundBy(pattern: unknown): string[] {
  if (!isNode(pattern)) return [];

  switch (pattern.type) {
    case "Identifier":
      return [pattern.name as string];
    case "ObjectPattern":
      return listOf(pattern.properties).flatMap((one) => boundBy(one.value ?? one));
    case "ArrayPattern":
      return listOf(pattern.elements).flatMap(boundBy);
    case "AssignmentPattern":
      return boundBy(pattern.left);
    case "RestElement":
      return boundBy(pattern.argument);
    default:
      return [];
  }
}

// The names one statement declares, those it imports or exports included.
export function declaredBy(statement: Node): string[] {
  if (isNode(statement.declaration)) return declaredBy(statement.declaration);
  if (statement.type === "ImportDeclaration") {
    return listOf(statement.specifiers).flatMap((one) => boundBy(one.local));
  }

  const variables = listOf(statement.declarations).flatMap((one) => boundBy(one.id));

  // `TSDeclareFunction` is one with no body, as in the types of a package.
  const isNamed = /Declaration$|^TSDeclareFunction$/.test(statement.type);

  return [...variables, ...(isNamed ? boundBy(statement.id) : [])];
}

// The names a program or a block declares in its own statements.
export const declaredIn = (block: Node): string[] => listOf(block.body).flatMap(declaredBy);

// The names a node gives the code inside it.
export function givenBy(node: Node): string[] {
  if (FUNCTIONS.includes(node.type)) {
    return [...listOf(node.params).flatMap(boundBy), ...boundBy(node.id)];
  }
  if (node.type === "BlockStatement" || node.type === "Program") return declaredIn(node);
  if (node.type === "CatchClause") return boundBy(node.param);
  if (node.type.startsWith("For")) {
    return [node.init, node.left].flatMap((one) => (isNode(one) ? declaredBy(one) : []));
  }

  return [];
}

// Every name the code under a node binds for itself.
export function boundUnder(root: Node, given = givenBy): Set<string> {
  const names = new Set<string>();
  walk(root, (node) => {
    for (const name of given(node)) names.add(name);
  });

  return names;
}
