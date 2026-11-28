import type { Matched } from "../../../src/bridge/protocol.ts";
import type { RuleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";

// The project's rules among those the page applies to a node, in the order the
// page holds them, each once. A rule whose stylesheet has no source map, or
// whose source lienzo cannot edit, such as Sass, is left out.
export async function rulesOf(applied: Matched[]): Promise<RuleData[]> {
  const results = await Promise.all(applied.map((matched) => run("rule.find", matched)));
  const rules = results.flatMap((result) => (result.ok ? [result.data as RuleData] : []));

  return rules.filter((rule, at) => rules.findIndex((other) => sameRule(other, rule)) === at);
}

// A rule is the same rule while its file, selector and condition stay, though
// its declarations change.
export const ruleKey = (rule: RuleData) => [rule.file, rule.selector, rule.condition].join("\n");

export const sameRule = (one: RuleData, other: RuleData) => ruleKey(one) === ruleKey(other);
