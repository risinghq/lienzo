// What the style groups show and edit.
export const edited = [
  "display",
  "flex-direction",
  "align-items",
  "justify-content",
  "gap",
  "flex-wrap",
  "grid-template-columns",
  "grid-template-rows",
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "aspect-ratio",
  "overflow",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "z-index",
  "padding-top",
  "padding-bottom",
  "padding-left",
  "padding-right",
  "margin-top",
  "margin-bottom",
  "margin-left",
  "margin-right",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "text-align",
  "font-style",
  "text-decoration-line",
  "text-transform",
  "color",
  "background-color",
  "border-radius",
  "opacity",
  "border-width",
  "border-style",
  "border-color",
  "box-shadow",
] as const;

export type Edited = (typeof edited)[number];

const hex = (part: string) => Number(part).toString(16).padStart(2, "0");

const LONG_PIXELS = /(\d+\.\d{3,})px/g;

// The browser lays out in fractions of a pixel that nobody typed.
const rounded = (value: string) =>
  value.replace(LONG_PIXELS, (_, pixels) => `${Number(Number(pixels).toFixed(2))}px`);

export function shownValue(value: string): string {
  if (value === "rgba(0, 0, 0, 0)") return "transparent";
  const match = /^rgba?\((\d+), (\d+), (\d+)(?:, 1)?\)$/.exec(value);

  return match ? `#${hex(match[1]!)}${hex(match[2]!)}${hex(match[3]!)}` : rounded(value);
}
