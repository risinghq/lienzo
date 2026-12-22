import type { Breakpoint, Result } from "../../../src/protocol.ts";
import { apply, applyTogether } from "./edits.ts";
import { frames } from "./frames.ts";
import { setNotice, type Edit } from "./notice.ts";
import { detail, detailOf, type Detail } from "./read.ts";
import { locations, selected, selection, setWidened, widened } from "./selection.ts";

export const everywhere = () => widened() !== undefined && widened() === selected()?.at;

export function setEverywhere(on: boolean) {
  setWidened(on ? selected()?.at : undefined);
}

function breakpointAt(breakpoints: Breakpoint[], width: number): Breakpoint | undefined {
  return breakpoints.filter((breakpoint) => breakpoint.width <= width).at(-1);
}

// Every selected element is in one frame, so one width holds for all of them.
function breakpointOf(known: Detail | undefined): Breakpoint | undefined {
  const frame = frames.find((candidate) => candidate.id === selected()?.frame);
  const style = known?.style;

  return style?.source === "tailwind" && frame
    ? breakpointAt(style.breakpoints, frame.width)
    : undefined;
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

export function narrowReach(): string | undefined {
  const reached = breakpointOf(detail());
  if (reached) return `From ${reached.width} px (${reached.name})`;

  const condition = heldCondition(detail());
  return condition && `Only with ${condition}`;
}

export const writable = () => detail()?.style !== undefined;

function styleEdit(known: Detail | undefined, property: string, value: string): Edit | undefined {
  if (!known?.style) return undefined;

  const { at, style } = known;
  if (style.source === "rule") {
    const condition = everywhere() ? "" : (heldCondition(known) ?? "");
    const { file, selector } = style;

    return { name: "rule.set", params: { file, selector, condition, property, value } };
  }

  const variant = everywhere() ? "" : (breakpointOf(known)?.name ?? "");
  return { name: "style.set", params: { at, property, value, variant } };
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

export const setStyle = (property: string, value: string) => setStyles({ [property]: value });
