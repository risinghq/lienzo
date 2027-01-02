import { createMemo } from "solid-js";
import type { Applied } from "../../../../src/bridge/protocol.ts";
import type { ElementData, RuleData, StyleData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "../frames/layers.ts";
import { rulesOf, sameRule } from "../link/matched.ts";
import { setNotice } from "../link/notice.ts";
import { selected, type Target } from "../frames/selection.ts";
import { writtenRule } from "../lib/written.ts";

type Read = { at: string; data: ElementData; module: RuleData[]; style?: StyleData };

// An element whose source cannot be read now, such as while its file does not
// parse, and why.
type Unread = { at: string; reason: string };

// A style field writes the element's own `rules`, and never `generated`, the
// rules of its `::before` and `::after`.
export type Detail = {
  at: string;
  data: ElementData;
  rules: RuleData[];
  generated: RuleData[];
  style?: StyleData;
};

// What an edit of a style needs to know of an element.
export type Styled = Pick<Detail, "at" | "rules" | "style">;

async function moduleRuleOf(at: string): Promise<RuleData[]> {
  const result = await read("rule.get", { at });

  return result.ok ? [result.data as RuleData] : [];
}

export async function styleOf(at: string): Promise<StyleData | undefined> {
  const result = await read("style.get", { at });

  return result.ok ? (result.data as StyleData) : undefined;
}

async function sourceOf(at: string): Promise<Read | Unread> {
  const [result, style, module] = await Promise.all([
    read("element.get", { at }),
    styleOf(at),
    moduleRuleOf(at),
  ]);
  if (!result.ok) return { at, reason: result.reason };

  return { at, data: result.data as ElementData, module, style };
}

// The style of an element no Tailwind class or CSS module sets, by the rules the
// page applies to it.
function plainStyle(rules: RuleData[]): StyleData | undefined {
  const rule = writtenRule(rules);
  if (!rule) return undefined;

  const { file, line, selector, breakpoints } = rule;
  const declarations = rule.declarations.map((declaration) => ({ ...declaration, variant: "" }));

  return { source: "rule", by: "selector", file, line, selector, declarations, breakpoints };
}

function current<T extends { at: string }>(answer: () => T | undefined): T | undefined {
  const last = answer();

  return last && last.at === selected()?.at ? last : undefined;
}

async function pageRulesOf(target: Target): Promise<Applied<RuleData>> {
  const applied = await ask(target.frame, "matched", { ref: target }).catch(() => null);

  return await rulesOf(applied ?? []);
}

// Whether the source names what styles the element. In a Tailwind project one
// whose classes are all hand-written takes its style from their rules, and a
// utility beside them would lose to a rule outside every layer.
function isStated(data: ElementData, style: StyleData | undefined): boolean {
  if (!style) return false;
  if (style.source === "rule") return style.by !== "selector";

  return !data.classes || style.utilities.length > 0;
}

function detailFrom({ at, data, module, style }: Read, page: Applied<RuleData>): Detail {
  const unseen = module.filter((rule) => !page.own.some((one) => sameRule(one, rule)));
  const rules = [...page.own, ...unseen];

  // The page knows every rule that reaches the element, and the source some.
  const found = isStated(data, style) ? style : (plainStyle(rules) ?? style);

  return { at, data, rules, generated: page.generated, style: found };
}

// What the source says of an element now, selected or not.
export async function detailOf(target: Target): Promise<Detail | undefined> {
  const [read, page] = await Promise.all([sourceOf(target.at), pageRulesOf(target)]);
  if ("data" in read) return detailFrom(read, page);

  setNotice(read.reason);
  return undefined;
}

const answer = createAnswer(() => {
  revision();
  const at = selected()?.at;

  return at ? sourceOf(at) : undefined;
});

// Why the source of the selected element cannot be read, when it cannot.
export function unreadReason(): string | undefined {
  const read = current(answer);

  return read && "reason" in read ? read.reason : undefined;
}

const appliedTo = async (target: Target) => ({ at: target.at, rules: await pageRulesOf(target) });

const found = createAnswer(() => {
  revision();
  pageChanges();
  const target = selected();

  return target?.at ? appliedTo(target) : undefined;
});

export const detail = createMemo((): Detail | undefined => {
  const read = current(answer);
  const page = current(found)?.rules;

  return read && "data" in read && page ? detailFrom(read, page) : undefined;
});
