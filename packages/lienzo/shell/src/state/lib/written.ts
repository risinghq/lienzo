import { compare, selectorSpecificity, type Specificity } from "@csstools/selector-specificity";
import parser from "postcss-selector-parser";
import type { RuleData } from "../../../../src/protocol.ts";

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

// A state an element stays in, as the current link of a menu does. Its rule
// reaches one of a group.
const STATE = new RegExp(
  [
    /:(checked|indeterminate|disabled|enabled|invalid|valid|open|popover-open)\b/,
    /\[aria-(current|selected|checked|pressed|expanded|disabled|invalid|busy)\b/,
    /\[data-(state|current|selected|checked|pressed|expanded|disabled|active|open)\b/,
    /\[(open|checked|disabled)\b/,
    /\.(is-[\w-]+|active|current|selected)(?![\w-])/,
  ]
    .map(({ source }) => source)
    .join("|"),
  "i",
);

const isOfState = ({ selector }: RuleData) => STATE.test(selector);

// `padding` states `padding-left` too.
const states = ({ declarations }: RuleData, property: string) =>
  declarations.some((one) => one.property === property || property.startsWith(`${one.property}-`));

// The rule of the whole group, or the last one when each is for a state.
export function writtenRule(rules: RuleData[]): RuleData | undefined {
  const resting = restingRules(rules);

  return resting.findLast((rule) => !isOfState(rule)) ?? resting.at(-1);
}

// The rules for a state the element is in that win over the written one.
export function stateRules(rules: RuleData[]): RuleData[] {
  const resting = restingRules(rules);
  const written = writtenRule(rules);

  return written ? resting.slice(resting.indexOf(written) + 1) : [];
}

// The rule a field writes for one property. In the group's rule, a value that a
// state's rule also states would not show.
export const ruleFor = (rules: RuleData[], property: string) =>
  stateRules(rules).findLast((rule) => states(rule, property)) ?? writtenRule(rules);
