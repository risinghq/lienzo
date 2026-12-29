import type { Breakpoint, Result } from "../../../src/protocol.ts";
import { apply, applyTogether } from "./edits.ts";
import { frames } from "./frames.ts";
import { setNotice, type Edit } from "./notice.ts";
import { endPreview, newPreview, show } from "./preview.ts";
import { detail, detailOf, type Detail } from "./read.ts";
import { chosenReach, locations, selected, selection, setChosenReach } from "./selection.ts";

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

const isEdit = (edit: Edit | undefined): edit is Edit => edit !== undefined;

// One edit per element, or one for the elements that share a rule. A rule can
// sit above the elements in their own file, so rules are written last.
function together(edits: Edit[]): Edit[] {
  const once = [...new Map(edits.map((edit) => [JSON.stringify(edit), edit])).values()];

  return [
    ...once.filter(({ name }) => name === "style.set"),
    ...once.filter(({ name }) => name !== "style.set"),
  ];
}

// By property. However many elements and properties there are, one undo takes
// them all back.
export async function setStyles(styles: Record<string, string>): Promise<Result | undefined> {
  const targets = locations().flatMap((at) => selection().find((one) => one.at === at) ?? []);
  const several = targets.length > 1;
  const known = several ? await Promise.all(targets.map(detailOf)) : [detail()];
  const edits = known.flatMap((one) =>
    Object.entries(styles).map(([property, value]) => styleEdit(one, property, value)),
  );

  if (!edits.every(isEdit)) {
    if (several) {
      setNotice("One of the selected elements has no style to write, so nothing changed.");
    }
    return undefined;
  }

  const [only, ...more] = edits;
  if (only && more.length === 0) return apply(only.name, only.params);

  return applyTogether(together(edits));
}

// The page shows the value at once: on a shared canvas the edit takes a second
// or more to come back.
export async function setStyle(property: string, value: string) {
  const target = selected();
  if (!target || !writable()) return;

  const preview = { id: newPreview(), target, styles: { [property]: value } };
  const before = locations();
  show(preview, before);

  let result: Result | undefined;
  try {
    result = await setStyles(preview.styles);
  } finally {
    await endPreview(preview, before, result);
  }
}
