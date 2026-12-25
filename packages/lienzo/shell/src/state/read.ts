import { createMemo, createResource } from "solid-js";
import type { ElementData, RuleData, StyleData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "./layers.ts";
import { rulesOf, sameRule } from "./matched.ts";
import { setNotice } from "./notice.ts";
import { selected, type Target } from "./selection.ts";

type Read = { at: string; data: ElementData; module: RuleData[]; style?: StyleData };

export type Detail = { at: string; data: ElementData; rules: RuleData[]; style?: StyleData };

async function moduleRuleOf(at: string): Promise<RuleData[]> {
  const result = await read("rule.get", { at });

  return result.ok ? [result.data as RuleData] : [];
}

async function styleOf(at: string): Promise<StyleData | undefined> {
  const result = await read("style.get", { at });

  return result.ok ? (result.data as StyleData) : undefined;
}

async function sourceOf(at: string, matters = () => true): Promise<Read | undefined> {
  const [result, style, module] = await Promise.all([
    read("element.get", { at }),
    styleOf(at),
    moduleRuleOf(at),
  ]);
  if (!result.ok) {
    if (matters()) setNotice(result.reason);
    return undefined;
  }

  return { at, data: result.data as ElementData, module, style };
}

function lastPlainRule(rules: RuleData[]): StyleData | undefined {
  const last = rules.filter((rule) => rule.condition === "").at(-1);

  return (
    last && {
      source: "rule",
      file: last.file,
      line: last.line,
      selector: last.selector,
      declarations: [],
      breakpoints: [],
    }
  );
}

function current<T extends { at: string }>(answer: { latest: T | undefined }): T | undefined {
  const last = answer.latest;

  return last && last.at === selected()?.at ? last : undefined;
}

async function pageRulesOf(target: Target): Promise<RuleData[]> {
  const applied = await ask(target.frame, "matched", { ref: target }).catch(() => null);

  return applied ? await rulesOf(applied) : [];
}

function detailFrom({ at, data, module, style }: Read, page: RuleData[]): Detail {
  const rules = [...page, ...module.filter((rule) => !page.some((one) => sameRule(one, rule)))];

  return { at, data, rules, style: style ?? lastPlainRule(rules) };
}

// What the source says of an element now, selected or not.
export async function detailOf(target: Target): Promise<Detail | undefined> {
  const [known, page] = await Promise.all([sourceOf(target.at), pageRulesOf(target)]);

  return known && detailFrom(known, page);
}

// The last element whose source was read.
let known: string | undefined;

const [answer] = createResource(
  () => {
    const target = selected();
    return target?.at ? { at: target.at, revision: revision() } : undefined;
  },
  // The page tells of a changed file before the edit's own answer says where
  // the element went, so a read of its old place can fail after that.
  async ({ at }) => {
    const read = await sourceOf(at, () => selected()?.at === at && known !== at);
    if (read) known = at;

    return read;
  },
);

// Whether an edit made outside the canvas left nothing at the selected
// element's place.
export const isLost = () => answer.state === "ready" && !answer() && known === selected()?.at;

const [found] = createResource(
  () => {
    const target = selected();
    return target?.at ? { target, revision: revision(), page: pageChanges() } : undefined;
  },
  async ({ target }) => ({ at: target.at, rules: await pageRulesOf(target) }),
);

export const detail = createMemo((): Detail | undefined => {
  const read = current(answer);
  const page = current(found)?.rules;

  return read && page && detailFrom(read, page);
});
