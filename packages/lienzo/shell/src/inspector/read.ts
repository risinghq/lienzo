import type { ElementData, RuleData, StyleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { setNotice } from "../state/notice.ts";
import { selected } from "../state/selection.ts";

export type Read = { at: string; data: ElementData; module: RuleData[]; style?: StyleData };

async function moduleRuleOf(at: string): Promise<RuleData[]> {
  const result = await run("rule.get", { at });

  return result.ok ? [result.data as RuleData] : [];
}

async function styleOf(at: string): Promise<StyleData | undefined> {
  const result = await run("style.get", { at });

  return result.ok ? (result.data as StyleData) : undefined;
}

export async function read(at: string): Promise<Read | undefined> {
  const result = await run("element.get", { at });
  if (!result.ok) {
    setNotice(result.reason);
    return undefined;
  }

  const data = result.data as ElementData;
  const [module, style] = await Promise.all([
    data.classes === null ? moduleRuleOf(at) : [],
    styleOf(at),
  ]);

  return { at, data, module, style };
}

export function lastPlainRule(rules: RuleData[]): StyleData | undefined {
  const last = rules.filter((rule) => rule.condition === "").at(-1);

  return last && { source: "rule", file: last.file, selector: last.selector, declarations: [] };
}

export function current<T extends { at: string }>(answer: {
  latest: T | undefined;
}): T | undefined {
  const last = answer.latest;

  return last && last.at === selected()?.at ? last : undefined;
}
