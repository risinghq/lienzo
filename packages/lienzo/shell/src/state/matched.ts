import type { Matched } from "../../../src/bridge/protocol.ts";
import type { Result, RuleData } from "../../../src/protocol.ts";
import { read } from "../api.ts";

const dataOf = <T>(results: Result[]) =>
  results.flatMap((result) => (result.ok ? [result.data as T] : []));

const find = ({ css, from, offsets }: Matched) =>
  read("rule.find", { css, offsets: JSON.stringify(offsets), ...(from && { from }) });

export async function rulesOf(applied: Matched[]): Promise<RuleData[]> {
  const sheets = dataOf<Result[]>(await Promise.all(applied.map(find)));
  const rules = dataOf<RuleData>(sheets.flat());

  return rules.filter((rule, at) => rules.findIndex((other) => sameRule(other, rule)) === at);
}

export const ruleKey = (rule: RuleData) => [rule.file, rule.selector, rule.condition].join("\n");

export const sameRule = (one: RuleData, other: RuleData) => ruleKey(one) === ruleKey(other);
