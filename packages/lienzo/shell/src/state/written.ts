import { compare, selectorSpecificity, type Specificity } from "@csstools/selector-specificity";
import parser from "postcss-selector-parser";
import type { RuleData } from "../../../src/protocol.ts";

// A clicked element is under the pointer, so its `:hover` rules match it too.
const PASSING = /:(hover|active|focus|focus-visible|focus-within|target)\b/i;

// The lowest of a list: `a, #menu` reaches an element as `a` at least.
function specificityOf({ selector }: RuleData): Specificity {
  const each = parser()
    .astSync(selector)
    .nodes.map((one) => selectorSpecificity(one));

  return each.reduce((lowest, one) => (compare(one, lowest) < 0 ? one : lowest));
}

// The rules that hold on every screen, with nothing pointed at or focused, of
// those that apply to an element in the order the page holds them. The last one
// wins.
export function restingRules(rules: RuleData[]): RuleData[] {
  return rules
    .filter(({ condition, selector }) => condition === "" && !PASSING.test(selector))
    .map((rule) => ({ rule, specificity: specificityOf(rule) }))
    .sort((one, other) => compare(one.specificity, other.specificity))
    .map(({ rule }) => rule);
}

// The rule a style field writes.
export const writtenRule = (rules: RuleData[]) => restingRules(rules).at(-1);
