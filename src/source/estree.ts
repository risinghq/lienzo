// What oxc and Svelte's parser both produce: ESTree nodes with offsets.

export type Node = { type: string; start: number; end: number; [key: string]: unknown };

// `styles.card` or `styles["card"]`: one member of one object.
export type MemberName = { object: string; property: string };

export function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && "type" in value;
}

export function walk(node: Node, visit: (node: Node) => void) {
  visit(node);

  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) walk(item, visit);
    } else if (isNode(value)) {
      walk(value, visit);
    }
  }
}

export function memberOf(expression: Node): MemberName | undefined {
  if (expression.type !== "MemberExpression") return undefined;
  if (!isNode(expression.object) || expression.object.type !== "Identifier") return undefined;

  const object = expression.object.name as string;
  const key = expression.property;
  if (!isNode(key)) return undefined;

  if (!expression.computed && key.type === "Identifier") {
    return { object, property: key.name as string };
  }
  if (expression.computed && key.type === "Literal" && typeof key.value === "string") {
    return { object, property: key.value };
  }

  return undefined;
}

// What each default import of a program names: `import styles from
// "./a.module.css"` maps `styles` to `./a.module.css`.
export function defaultImportsOf(program: Node, into = new Map<string, string>()) {
  for (const statement of program.body as Node[]) {
    if (statement.type !== "ImportDeclaration" || !isNode(statement.source)) continue;

    for (const specifier of statement.specifiers as Node[]) {
      if (specifier.type !== "ImportDefaultSpecifier" || !isNode(specifier.local)) continue;
      into.set(specifier.local.name as string, statement.source.value as string);
    }
  }

  return into;
}
