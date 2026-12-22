import { createSignal } from "solid-js";
import type { Breakpoint, Result } from "../../../src/protocol.ts";
import { apply } from "./edits.ts";
import { frames } from "./frames.ts";
import { detail } from "./read.ts";
import { selected } from "./selection.ts";

const [widened, setWidened] = createSignal<string>();

export const everywhere = () => widened() !== undefined && widened() === selected()?.at;

export function setEverywhere(on: boolean) {
  setWidened(on ? selected()?.at : undefined);
}

function breakpointAt(breakpoints: Breakpoint[], width: number): Breakpoint | undefined {
  return breakpoints.filter((breakpoint) => breakpoint.width <= width).at(-1);
}

function breakpoint(): Breakpoint | undefined {
  const frame = frames.find((candidate) => candidate.id === selected()?.frame);
  const style = detail()?.style;

  return style?.source === "tailwind" && frame
    ? breakpointAt(style.breakpoints, frame.width)
    : undefined;
}

function heldCondition(): string | undefined {
  const { style, rules = [] } = detail() ?? {};
  if (style?.source !== "rule") return undefined;

  return rules
    .filter(
      (rule) =>
        rule.file === style.file && rule.selector === style.selector && rule.condition !== "",
    )
    .at(-1)?.condition;
}

export function narrowReach(): string | undefined {
  const reached = breakpoint();
  if (reached) return `From ${reached.width} px (${reached.name})`;

  const condition = heldCondition();
  return condition && `Only with ${condition}`;
}

export const writable = () => detail()?.style !== undefined;

export async function setStyle(property: string, value: string): Promise<Result | undefined> {
  const known = detail();
  if (!known?.style) return undefined;

  const { at, style } = known;
  if (style.source === "rule") {
    const condition = everywhere() ? "" : (heldCondition() ?? "");
    const { file, selector } = style;

    return apply("rule.set", { file, selector, condition, property, value });
  }

  const variant = everywhere() ? "" : (breakpoint()?.name ?? "");
  return apply("style.set", { at, property, value, variant });
}
