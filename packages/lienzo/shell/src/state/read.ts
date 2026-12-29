import { createMemo, createResource } from "solid-js";
import type { Applied } from "../../../src/bridge/protocol.ts";
import type { ElementData, RuleData, StyleData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "./layers.ts";
import { rulesOf, sameRule } from "./matched.ts";
import { setNotice } from "./notice.ts";
import { selected, type Target } from "./selection.ts";
import { writtenRule } from "./written.ts";

type Read = { at: string; data: ElementData; module: RuleData[]; style?: StyleData };

// A style field writes the element's own `rules`, and never `generated`, the
// rules of its `::before` and `::after`.
export type Detail = {
  at: string;
  data: ElementData;
  rules: RuleData[];
  generated: RuleData[];
  style?: StyleData;
};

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

// The style of an element no Tailwind class or CSS module sets.
function plainStyle(rules: RuleData[]): StyleData | undefined {
  const rule = writtenRule(rules);
  if (!rule) return undefined;

  const { file, line, selector, breakpoints } = rule;
  const declarations = rule.declarations.map((declaration) => ({ ...declaration, variant: "" }));

  return { source: "rule", file, line, selector, declarations, breakpoints };
}

function current<T extends { at: string }>(answer: { latest: T | undefined }): T | undefined {
  const last = answer.latest;

  return last && last.at === selected()?.at ? last : undefined;
}

async function pageRulesOf(target: Target): Promise<Applied<RuleData>> {
  const applied = await ask(target.frame, "matched", { ref: target }).catch(() => null);

  return await rulesOf(applied ?? []);
}

function detailFrom({ at, data, module, style }: Read, page: Applied<RuleData>): Detail {
  const unseen = module.filter((rule) => !page.own.some((one) => sameRule(one, rule)));
  const rules = [...page.own, ...unseen];

  return { at, data, rules, generated: page.generated, style: style ?? plainStyle(rules) };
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
