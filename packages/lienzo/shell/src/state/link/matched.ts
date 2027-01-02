import type { Applied, Matched } from "../../../../src/bridge/protocol.ts";
import type { Result, RuleData } from "../../../../src/protocol.ts";
import { readSource } from "../../api.ts";

const dataOf = <T>(results: Result[]) =>
  results.flatMap((result) => (result.ok ? [result.data as T] : []));

const once = (rules: RuleData[]) =>
  rules.filter((rule, at) => rules.findIndex((other) => sameRule(other, rule)) === at);

// Asks for a stylesheet's rules in one call, which carries its whole text.
async function find({ css, from, offsets }: Matched): Promise<Applied<Result>> {
  const all = JSON.stringify([...offsets.own, ...offsets.generated]);
  const answer = await readSource("rule.find", { css, offsets: all, ...(from && { from }) });
  const found = answer.ok ? (answer.data as Result[]) : [];

  return { own: found.slice(0, offsets.own.length), generated: found.slice(offsets.own.length) };
}

export async function rulesOf(applied: Matched[]): Promise<Applied<RuleData>> {
  const sheets = await Promise.all(applied.map(find));

  return {
    own: once(dataOf<RuleData>(sheets.flatMap(({ own }) => own))),
    generated: once(dataOf<RuleData>(sheets.flatMap(({ generated }) => generated))),
  };
}

export const ruleKey = (rule: RuleData) => [rule.file, rule.selector, rule.condition].join("\n");

export const sameRule = (one: RuleData, other: RuleData) => ruleKey(one) === ruleKey(other);
