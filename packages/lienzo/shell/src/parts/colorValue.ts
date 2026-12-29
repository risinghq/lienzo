import valueParser from "postcss-value-parser";

export type ColorToken = { name: string; value: string };

export function resolveColor(
  value: string,
  tokens: ColorToken[],
  seen = new Set<string>(),
): string {
  const parsed = valueParser(value);

  return valueParser.stringify(parsed.nodes, (node) => {
    if (node.type !== "function" || node.value.toLowerCase() !== "var") return undefined;
    const name = node.nodes.find((part) => part.type === "word")?.value;
    if (!name || seen.has(name)) return "";

    const token = tokens.find((candidate) => candidate.name === name);
    const comma = node.nodes.findIndex((part) => part.type === "div" && part.value === ",");
    const fallback = comma < 0 ? "" : valueParser.stringify(node.nodes.slice(comma + 1));

    return resolveColor(token?.value ?? fallback, tokens, new Set([...seen, name]));
  });
}

export function colorBranches(value: string): string[] {
  const nodes = valueParser(value).nodes.filter(
    (node) => node.type !== "space" && node.type !== "comment",
  );
  const only = nodes[0];
  if (nodes.length !== 1 || only?.type !== "function" || only.value.toLowerCase() !== "light-dark")
    return [value];

  const comma = only.nodes.findIndex((node) => node.type === "div" && node.value === ",");
  if (comma < 0) return [value];

  return [only.nodes.slice(0, comma), only.nodes.slice(comma + 1)].map((branch) =>
    valueParser.stringify(branch).trim(),
  );
}

export function replaceBranch(value: string, index: number, next: string): string {
  const branches = colorBranches(value);
  branches[index] = next;

  return branches.length === 2 ? `light-dark(${branches.join(", ")})` : next;
}
