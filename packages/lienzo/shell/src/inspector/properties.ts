import type { Breakpoint } from "../../../src/protocol.ts";

export const groups: { label: string; properties: string[] }[] = [
  {
    label: "Layout",
    properties: ["display", "flex-direction", "align-items", "justify-content", "gap"],
  },
  { label: "Size", properties: ["width", "height"] },
  {
    label: "Padding",
    properties: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  },
  { label: "Margin", properties: ["margin-top", "margin-right", "margin-bottom", "margin-left"] },
  {
    label: "Text",
    properties: ["font-size", "font-weight", "line-height", "text-align", "color"],
  },
  { label: "Background and border", properties: ["background-color", "border-radius"] },
];

export const edited = groups.flatMap((group) => group.properties);

export function breakpointAt(breakpoints: Breakpoint[], width: number): Breakpoint | undefined {
  return breakpoints.filter((breakpoint) => breakpoint.width <= width).at(-1);
}

const hex = (part: string) => Number(part).toString(16).padStart(2, "0");

export function shownValue(value: string): string {
  const match = /^rgba?\((\d+), (\d+), (\d+)(?:, 1)?\)$/.exec(value);

  return match ? `#${hex(match[1]!)}${hex(match[2]!)}${hex(match[3]!)}` : value;
}
