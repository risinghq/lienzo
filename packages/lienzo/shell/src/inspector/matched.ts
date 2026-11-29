import type { Matched } from "../../../src/bridge/protocol.ts";
import type { RuleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";

export async function rulesOf(applied: Matched[]): Promise<RuleData[]> {
  const results = await Promise.all(applied.map((matched) => run("rule.find", matched)));
  const rules = results.flatMap((result) => (result.ok ? [result.data as RuleData] : []));

  return rules.filter((rule, at) => rules.findIndex((other) => sameRule(other, rule)) === at);
}

export const ruleKey = (rule: RuleData) => [rule.file, rule.selector, rule.condition].join("\n");

export const sameRule = (one: RuleData, other: RuleData) => ruleKey(one) === ruleKey(other);
