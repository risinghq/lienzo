import type { Breakpoint } from "../../../src/protocol.ts";

// The properties the style section edits, in the groups it shows them.
export const groups: { label: string; properties: string[] }[] = [
  {
    label: "Disposición",
    properties: ["display", "flex-direction", "align-items", "justify-content", "gap"],
  },
  { label: "Tamaño", properties: ["width", "height"] },
  {
    label: "Relleno",
    properties: ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  },
  { label: "Margen", properties: ["margin-top", "margin-right", "margin-bottom", "margin-left"] },
  {
    label: "Texto",
    properties: ["font-size", "font-weight", "line-height", "text-align", "color"],
  },
  { label: "Fondo y borde", properties: ["background-color", "border-radius"] },
];

export const edited = groups.flatMap((group) => group.properties);

// The widest breakpoint a frame of this width reaches: the variant an edit
// made at this width writes, so narrower frames keep their style.
export function breakpointAt(breakpoints: Breakpoint[], width: number): Breakpoint | undefined {
  return breakpoints.filter((breakpoint) => breakpoint.width <= width).at(-1);
}

const hex = (part: string) => Number(part).toString(16).padStart(2, "0");

// A computed colour, `rgb(15, 23, 42)`, as `#0f172a`, so it gets a swatch.
// One with alpha below 1, or in another space, stays as the browser gives it.
export function shownValue(value: string): string {
  const match = /^rgba?\((\d+), (\d+), (\d+)(?:, 1)?\)$/.exec(value);

  return match ? `#${hex(match[1]!)}${hex(match[2]!)}${hex(match[3]!)}` : value;
}
