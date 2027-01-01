import type { TokenData } from "../../../src/protocol.ts";
import { namespaceOf, prefixOf } from "../lib/token-names.ts";
import { fitting } from "./fits.ts";

const OTHER = "other";

// Which group each token is listed in: the namespace its name states, or else
// the colours for a colour, or else the prefix it shares with other tokens.
export function groupsOf(tokens: TokenData[]): Map<string, string> {
  const colours = new Set(fitting(tokens, "color").map(({ name }) => name));
  const shared = Map.groupBy(tokens, ({ name }) => prefixOf(name));

  const groupOf = ({ name }: TokenData) => {
    const namespace = namespaceOf(name);
    if (namespace) return namespace;
    if (colours.has(name)) return "color";

    const prefix = prefixOf(name);
    return prefix && shared.get(prefix)!.length > 1 ? prefix : OTHER;
  };

  return new Map(tokens.map((token) => [token.name, groupOf(token)]));
}

// The names of the groups, with what belongs to none at the end.
export const orderOf = (groups: Map<string, string>): string[] => {
  const names = new Set(groups.values());

  return names.delete(OTHER) ? [...names, OTHER] : [...names];
};
