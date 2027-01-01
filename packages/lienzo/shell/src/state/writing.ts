import type { Sizing } from "../../../src/bridge/protocol.ts";
import type { Breakpoint, Result, RuleData } from "../../../src/protocol.ts";
import { apply, applyTogether } from "./edits.ts";
import { frames } from "./frames.ts";
import { sameRule } from "./matched.ts";
import { setNotice, type Edit } from "./notice.ts";
import { endPreview, newPreview, show, type Preview } from "./preview.ts";
import { saw } from "./problems.ts";
import { detail, detailOf, styleOf, unreadReason, type Styled } from "./read.ts";
import { evenly, following, isAlone, reachOf } from "./alike.ts";
import {
  addresses,
  chosenReach,
  selected,
  selection,
  setChosenReach,
  setSelected,
  type Target,
} from "./selection.ts";
import { besideSize, sizingOf, type Size } from "./sizing.ts";
import { ruleFor, stateRules } from "./written.ts";

function breakpointAt(breakpoints: Breakpoint[], width: number): Breakpoint | undefined {
  return breakpoints.filter((breakpoint) => breakpoint.width <= width).at(-1);
}

// Every selected element is in one frame, so one width holds for all of them.
function breakpointOf(known: Styled | undefined): Breakpoint | undefined {
  const frame = frames.find((candidate) => candidate.id === selected()?.frame);
  const style = known?.style;

  return style && frame ? breakpointAt(style.breakpoints, frame.width) : undefined;
}

type Place = Pick<RuleData, "file" | "selector">;

// The rule an edit of the property writes, for an element styled by one.
export function placeOf({ style, rules }: Styled, property: string): Place | undefined {
  if (style?.source !== "rule") return undefined;

  return (style.by === "selector" ? ruleFor(rules, property) : undefined) ?? style;
}

const conditionOf = (rules: RuleData[], { file, selector }: Place) =>
  rules.findLast(
    (rule) => rule.file === file && rule.selector === selector && rule.condition !== "",
  )?.condition;

const heldCondition = (known: Styled | undefined) =>
  known?.style?.source === "rule" ? conditionOf(known.rules, known.style) : undefined;

// Until the user chooses, a rule with no `@media` of its own is edited for every
// screen, so that a block is added to the stylesheet only on request.
function reachesEverywhere(known: Styled | undefined): boolean {
  const chosen = chosenReach();
  if (chosen && chosen.at === selected()?.at) return chosen.everywhere;

  return known?.style?.source === "rule" && heldCondition(known) === undefined;
}

export const everywhere = () => reachesEverywhere(detail());

export function setEverywhere(on: boolean) {
  const at = selected()?.at;
  setChosenReach(at ? { at, everywhere: on } : undefined);
}

export function narrowReach(): string | undefined {
  const condition = heldCondition(detail());
  if (condition) return `Only with ${condition}`;

  const reached = breakpointOf(detail());
  if (!reached) return undefined;

  return `From ${reached.width} px${reached.name && ` (${reached.name})`}`;
}

// The Tailwind variants that hold where the style fields write, narrowest
// first. They write under the last one.
export function reachedVariants(known: Styled | undefined = detail()): string[] {
  const reached = reachesEverywhere(known) ? undefined : breakpointOf(known);
  const breakpoints = known?.style?.breakpoints ?? [];
  const held = breakpoints.filter(({ width }) => reached !== undefined && width <= reached.width);

  return ["", ...held.map(({ name }) => name ?? "")];
}

// The rule the style fields write, which can style other elements too.
export function sharedRule(): { selector: string; file: string } | undefined {
  const style = detail()?.style;

  return style?.source === "rule" ? style : undefined;
}

// What the style fields write in the rule of a state the element is in, as the
// colour of a menu's current link.
export function ofState(): { selector: string; file: string; properties: string[] }[] {
  const known = detail();
  if (known?.style?.source !== "rule" || known.style.by !== "selector") return [];

  return stateRules(known.rules).map(({ selector, file, declarations }) => ({
    selector,
    file,
    properties: [...new Set(declarations.map(({ property }) => property))],
  }));
}

export const writable = () => detail()?.style !== undefined;

function styleEdit(known: Styled | undefined, property: string, value: string): Edit | undefined {
  if (!known?.style) return undefined;

  const { at, style } = known;
  const narrow = !reachesEverywhere(known);
  const reached = narrow ? breakpointOf(known) : undefined;
  if (style.source === "tailwind") {
    return { name: "style.set", params: { at, property, value, variant: reached?.name ?? "" } };
  }

  const { file, selector } = placeOf(known, property) ?? style;
  const condition = narrow ? (conditionOf(known.rules, { file, selector }) ?? "") : "";
  const rule = { file, selector, condition, property, value };

  return reached && !condition
    ? { name: "rule.set", params: { ...rule, breakpoint: `${reached.width}` } }
    : { name: "rule.set", params: rule };
}

// Whether the source states it exactly where the style fields write, so that
// taking it away does something.
export function isStatedHere(property: string, known: Styled | undefined = detail()): boolean {
  const style = known?.style;
  if (style?.source !== "tailwind") return statedStyle(property, known) !== undefined;

  const variant = reachedVariants(known).at(-1);

  return style.declarations.some((one) => one.property === property && one.variant === variant);
}

export function statedStyle(
  property: string,
  known: Styled | undefined = detail(),
): string | undefined {
  const style = known?.style;
  if (!style) return undefined;

  if (style.source === "tailwind") {
    for (const variant of reachedVariants(known).toReversed()) {
      const found = style.declarations.findLast(
        (one) => one.property === property && one.variant === variant,
      );
      if (found) return found.value;
    }
    return undefined;
  }

  const edit = styleEdit(known, property, "");
  if (edit?.name !== "rule.set") return undefined;
  const rule = known.rules.find(
    (one) =>
      one.file === edit.params.file &&
      one.selector === edit.params.selector &&
      one.condition === edit.params.condition,
  );

  return rule?.declarations.findLast((one) => one.property === property)?.value;
}

const isEdit = (edit: Edit | undefined): edit is Edit => edit !== undefined;

// One edit per element, or one for the elements that share a rule. A rule can
// sit above the elements in their own file, so rules are written last.
function together(edits: Edit[]): Edit[] {
  const once = [...new Map(edits.map((edit) => [JSON.stringify(edit), edit])).values()];

  return [
    ...once.filter(({ name }) => name !== "rule.set"),
    ...once.filter(({ name }) => name === "rule.set"),
  ];
}

// Those whose classes say how they look. One that takes its style from a rule
// may share it with elements that are not like the selected one. Classes are in
// the source, so the rules of the page are not read for them.
async function classesOf(targets: Target[]): Promise<Styled[]> {
  const known = await Promise.all(
    targets.map(async ({ at }) => ({ at, rules: [], style: await styleOf(at) })),
  );

  return known.filter(({ style }) => style?.source === "tailwind");
}

// Writes the edits that `editsOf` gives for each selected element and for the
// ones that follow it. However many there are, one undo takes them all back.
export async function writeSelection(
  editsOf: (known: Styled | undefined) => (Edit | undefined)[],
  followers: Target[] = [],
): Promise<Result | undefined> {
  const targets = addresses().flatMap((at) => selection().find((one) => one.at === at) ?? []);
  const several = targets.length > 1;
  const chosen = several ? await Promise.all(targets.map(detailOf)) : [detail()];
  const known = [...chosen, ...(await classesOf(followers))];
  const edits = known.flatMap(editsOf);

  if (!edits.every(isEdit)) {
    if (several) {
      setNotice("One of the selected elements has no style to write, so nothing changed.");
    }
    return undefined;
  }
  if (edits.length === 0) return undefined;

  const [only, ...more] = edits;
  if (only && more.length === 0) return apply(only.name, only.params);

  return applyTogether(together(edits));
}

// What a size and a flex item are without a style that says so.
const AT_REST: Record<string, string> = { width: "auto", height: "auto", flex: "0 1 auto" };

// The styles as an element that states some of them needs them: a size back at
// rest takes away what the source states, and `flex` its longhands with it.
function settled(known: Styled | undefined, styles: Record<string, string>) {
  const longhands = ["flex-grow", "flex-basis"].filter(
    (longhand) => "flex" in styles && isStatedHere(longhand, known),
  );
  const values = Object.entries(styles).flatMap(([property, value]): [string, string][] => {
    if (value !== AT_REST[property]) return [[property, value]];
    if (isStatedHere(property, known)) return [[property, ""]];

    // The longhands were all that kept it from resting.
    return property === "flex" && longhands.length > 0 ? [] : [[property, value]];
  });
  const clears = longhands.map((longhand): [string, string] => [longhand, ""]);

  // What goes comes last, so a class list never runs out of classes on the way.
  return [...values, ...clears].toSorted(
    ([, one], [, other]) => Number(one === "") - Number(other === ""),
  );
}

const AXES = [
  { both: "padding-inline", one: "padding-left", other: "padding-right" },
  { both: "padding-block", one: "padding-top", other: "padding-bottom" },
];

// Two equal sides as the one class people write for them: `px-6`, and not
// `pl-6 pr-6`.
function byAxis(known: Styled | undefined, styles: Record<string, string>) {
  if (known?.style?.source !== "tailwind") return styles;

  const written = { ...styles };
  for (const { both, one, other } of AXES) {
    const value = written[one];
    if (!value || value !== written[other]) continue;

    delete written[one];
    delete written[other];
    written[both] = value;
  }

  return written;
}

const editsTo = (known: Styled | undefined, styles: Record<string, string>) =>
  settled(known, byAxis(known, styles)).map(([property, value]) =>
    styleEdit(known, property, value),
  );

const withSize = (at: string, styles: Record<string, string>) => ({
  ...besideSize(at, styles),
  ...styles,
});

// By property.
export const setStyles = (styles: Record<string, string>, alone = isAlone()) =>
  writeSelection(
    (known) => editsTo(known, known ? withSize(known.at, styles) : styles),
    following(Object.keys(styles), alone),
  );

// Gives every selected element its width or its height another way, each as its
// own parent needs it.
export const setSizing = (size: Size, way: Sizing) =>
  writeSelection((known) => {
    const ways = known && sizingOf(known.at, size)?.ways;

    return ways ? editsTo(known, ways[way]) : [undefined];
  });

// Gives an element one style, as its fields in the inspector would.
export async function fixStyle(target: Target, property: string, value: string) {
  setSelected(target);
  const known = await detailOf(target);
  if (!known) return undefined;

  const edits = editsTo(known, { [property]: value }).filter(isEdit);
  const [only, ...more] = edits;
  if (!only) {
    setNotice(unreadReason() ?? "This element has no style to write.");
    return undefined;
  }

  return more.length === 0 ? apply(only.name, only.params) : applyTogether(together(edits));
}

// The style edits of the selected element, to run on another that has its
// classes. None when it takes its style from a rule, which both would share.
export function editsOnCopy(at: string, styles: Record<string, string>): Edit[] | undefined {
  const known = detail();
  if (known?.style?.source !== "tailwind") return undefined;

  return editsTo({ ...known, at }, styles).filter(isEdit);
}

// A value the page shows while it is chosen, and the source takes once kept.
function tryDeclaration(
  property: string,
  write: (value: string) => Promise<Result | undefined>,
  stylesOf = (value: string): Record<string, string> => ({ [property]: value }),
  edited = addresses(),
) {
  const target = selected();
  if (!target) return undefined;

  const id = newPreview();
  const showing = (value: string) => ({
    id,
    target,
    styles: withSize(target.at, stylesOf(value)),
  });
  let shown: Preview | undefined;

  const trial = {
    show(value: string) {
      shown = showing(value);
      show(shown, edited);
    },

    // The page keeps showing it until the edit is there: on a shared canvas
    // that takes a second or more.
    async keep(value: string): Promise<Result | undefined> {
      const kept = performance.now();
      trial.show(value);

      let result: Result | undefined;
      try {
        result = await write(value);
      } finally {
        await endPreview(showing(value), result);
      }
      if (result?.ok) saw({ shown: performance.now() - kept });

      return result;
    },

    drop() {
      if (shown) void endPreview(shown, undefined);
    },
  };

  return trial;
}

const RINGS = ["inset-shadow", "inset-ring-shadow", "ring-offset-shadow", "ring-shadow"];
const WITH_RINGS = [
  ...RINGS.map((part) => `var(--tw-${part}, 0 0 #0000)`),
  "var(--tw-shadow)",
].join(", ");

// As Tailwind draws it: its rings are `box-shadow` too, and stay while a shadow
// is tried.
const besideRings = (value: string) => ({
  "--tw-shadow": value === "none" ? "0 0 #0000" : value,
  "box-shadow": WITH_RINGS,
});

export function tryStyle(property: string) {
  if (!writable()) return undefined;
  const isComposed = property === "box-shadow" && detail()?.style?.source === "tailwind";
  const properties = evenly(property);
  const stylesOf = (value: string) => Object.fromEntries(properties.map((one) => [one, value]));

  return tryDeclaration(
    property,
    (value) => setStyles(stylesOf(value)),
    isComposed ? besideRings : stylesOf,
    reachOf(properties),
  );
}

export function tryRule(rule: RuleData, property: string) {
  if (detail()?.generated.some((one) => sameRule(one, rule))) return undefined;
  const { file, selector, condition } = rule;

  return tryDeclaration(property, (value) =>
    apply("rule.set", { file, selector, condition, property, value }),
  );
}

export const setStyle = async (property: string, value: string) => tryStyle(property)?.keep(value);
