import { createMemo, createResource } from "solid-js";
import type { ElementData, RuleData, StyleData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { ask } from "./bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "./layers.ts";
import { rulesOf, sameRule } from "./matched.ts";
import { setNotice } from "./notice.ts";
import { selected } from "./selection.ts";

type Read = { at: string; data: ElementData; module: RuleData[]; style?: StyleData };

export type Detail = { at: string; data: ElementData; rules: RuleData[]; style?: StyleData };

async function moduleRuleOf(at: string): Promise<RuleData[]> {
  const result = await run("rule.get", { at });

  return result.ok ? [result.data as RuleData] : [];
}

async function styleOf(at: string): Promise<StyleData | undefined> {
  const result = await run("style.get", { at });

  return result.ok ? (result.data as StyleData) : undefined;
}

async function read(at: string): Promise<Read | undefined> {
  const [result, style] = await Promise.all([run("element.get", { at }), styleOf(at)]);
  if (!result.ok) {
    setNotice(result.reason);
    return undefined;
  }

  const data = result.data as ElementData;
  const module = data.classes === null ? await moduleRuleOf(at) : [];

  return { at, data, module, style };
}

function lastPlainRule(rules: RuleData[]): StyleData | undefined {
  const last = rules.filter((rule) => rule.condition === "").at(-1);

  return last && { source: "rule", file: last.file, selector: last.selector, declarations: [] };
}

function current<T extends { at: string }>(answer: { latest: T | undefined }): T | undefined {
  const last = answer.latest;

  return last && last.at === selected()?.at ? last : undefined;
}

const [answer] = createResource(
  () => {
    const target = selected();
    return target?.at ? { at: target.at, revision: revision() } : undefined;
  },
  ({ at }) => read(at),
);

const [found] = createResource(
  () => {
    const target = selected();
    return target?.at ? { target, revision: revision(), page: pageChanges() } : undefined;
  },
  async ({ target }) => {
    const applied = await ask(target.frame, "matched", { ref: target }).catch(() => null);

    return { at: target.at, rules: applied ? await rulesOf(applied) : [] };
  },
);

export const detail = createMemo((): Detail | undefined => {
  const read = current(answer);
  const page = current(found)?.rules;
  if (!read || !page) return undefined;

  const { at, data, module, style } = read;
  const rules = [...page, ...module.filter((rule) => !page.some((one) => sameRule(one, rule)))];

  return { at, data, rules, style: style ?? lastPlainRule(rules) };
});
