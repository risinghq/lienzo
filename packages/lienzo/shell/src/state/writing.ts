import type { Sizing } from "../../../src/bridge/protocol.ts";
import type { Breakpoint, Result, RuleData } from "../../../src/protocol.ts";
import { apply, applyTogether } from "./edits.ts";
import { frames } from "./frames.ts";
import { sameRule } from "./matched.ts";
import { setNotice, type Edit } from "./notice.ts";
import { endPreview, newPreview, show, type Preview } from "./preview.ts";
import { detail, detailOf, type Detail } from "./read.ts";
import { addresses, chosenReach, selected, selection, setChosenReach } from "./selection.ts";
import { besideSize, sizingOf, type Size } from "./sizing.ts";

function breakpointAt(breakpoints: Breakpoint[], width: number): Breakpoint | undefined {
  return breakpoints.filter((breakpoint) => breakpoint.width <= width).at(-1);
}

// Every selected element is in one frame, so one width holds for all of them.
function breakpointOf(known: Detail | undefined): Breakpoint | undefined {
  const frame = frames.find((candidate) => candidate.id === selected()?.frame);
  const style = known?.style;

  return style && frame ? breakpointAt(style.breakpoints, frame.width) : undefined;
}

function heldCondition(known: Detail | undefined): string | undefined {
  const { style, rules = [] } = known ?? {};
  if (style?.source !== "rule") return undefined;

  return rules
    .filter(
      (rule) =>
        rule.file === style.file && rule.selector === style.selector && rule.condition !== "",
    )
    .at(-1)?.condition;
}

// Until the user chooses, a rule with no `@media` of its own is edited for every
// screen, so that a block is added to the stylesheet only on request.
function reachesEverywhere(known: Detail | undefined): boolean {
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
export function reachedVariants(known = detail()): string[] {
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

export const writable = () => detail()?.style !== undefined;

function styleEdit(known: Detail | undefined, property: string, value: string): Edit | undefined {
  if (!known?.style) return undefined;

  const { at, style } = known;
  const narrow = !reachesEverywhere(known);
  const reached = narrow ? breakpointOf(known) : undefined;
  if (style.source === "tailwind") {
    return { name: "style.set", params: { at, property, value, variant: reached?.name ?? "" } };
  }

  const { file, selector } = style;
  const condition = narrow ? (heldCondition(known) ?? "") : "";
  const rule = { file, selector, condition, property, value };

  return reached && !condition
    ? { name: "rule.set", params: { ...rule, breakpoint: `${reached.width}` } }
    : { name: "rule.set", params: rule };
}

// Whether the source states it exactly where the style fields write, so that
// taking it away does something.
export function isStatedHere(property: string, known = detail()): boolean {
  const style = known?.style;
  if (style?.source !== "tailwind") return statedStyle(property, known) !== undefined;

  const variant = reachedVariants(known).at(-1);

  return style.declarations.some((one) => one.property === property && one.variant === variant);
}

export function statedStyle(property: string, known = detail()): string | undefined {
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

// Writes the edits that `editsOf` gives for each selected element. However many
// there are, one undo takes them all back.
export async function writeSelection(
  editsOf: (known: Detail | undefined) => (Edit | undefined)[],
): Promise<Result | undefined> {
  const targets = addresses().flatMap((at) => selection().find((one) => one.at === at) ?? []);
  const several = targets.length > 1;
  const known = several ? await Promise.all(targets.map(detailOf)) : [detail()];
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
function settled(known: Detail | undefined, styles: Record<string, string>) {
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

const editsTo = (known: Detail | undefined, styles: Record<string, string>) =>
  settled(known, styles).map(([property, value]) => styleEdit(known, property, value));

const withSize = (at: string, styles: Record<string, string>) => ({
  ...besideSize(at, styles),
  ...styles,
});

// By property.
export const setStyles = (styles: Record<string, string>) =>
  writeSelection((known) => editsTo(known, known ? withSize(known.at, styles) : styles));

// Gives every selected element its width or its height another way, each as its
// own parent needs it.
export const setSizing = (size: Size, way: Sizing) =>
  writeSelection((known) => {
    const ways = known && sizingOf(known.at, size)?.ways;

    return ways ? editsTo(known, ways[way]) : [undefined];
  });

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
) {
  const target = selected();
  if (!target) return undefined;

  const edited = addresses();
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
      trial.show(value);

      let result: Result | undefined;
      try {
        result = await write(value);
      } finally {
        await endPreview(showing(value), result);
      }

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

  return tryDeclaration(
    property,
    (value) => setStyles({ [property]: value }),
    isComposed ? besideRings : undefined,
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
