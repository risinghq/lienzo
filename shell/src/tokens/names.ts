import type { TokenData } from "../../../src/protocol.ts";

export type Group = { name: string; tokens: TokenData[] };

// `--color-brand` is `brand` in the namespace `color`.
const NAMESPACED = /^--([^-]+)-(.+)$/;

export function labelOf(name: string): string {
  return NAMESPACED.exec(name)?.[2] ?? name.slice(2);
}

function namespaceOf(name: string): string {
  return NAMESPACED.exec(name)?.[1] ?? "otros";
}

// Groups tokens by namespace, in the order the stylesheets declare them.
export function groupsOf(tokens: TokenData[]): Group[] {
  const groups = new Map<string, TokenData[]>();

  for (const token of tokens) {
    const name = namespaceOf(token.name);
    groups.set(name, [...(groups.get(name) ?? []), token]);
  }

  return [...groups].map(([name, held]) => ({ name, tokens: held }));
}

// The value as `#rrggbb`, which a colour input needs, when it is a hex colour
// with no alpha.
export function hexOf(value: string): string | undefined {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;

  return /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}
