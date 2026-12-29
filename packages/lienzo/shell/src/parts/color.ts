import {
  blend,
  converter,
  formatCss,
  formatHex,
  formatHex8,
  inGamut,
  modeA98,
  modeHsl,
  modeHwb,
  modeLab,
  modeLch,
  modeLrgb,
  modeOklab,
  modeOklch,
  modeP3,
  modeProphoto,
  modeRec2020,
  modeRgb,
  modeXyz50,
  modeXyz65,
  parse,
  useMode,
  wcagContrast,
  type Color,
  type Oklch,
} from "culori/fn";
import valueParser from "postcss-value-parser";

for (const mode of [
  modeRgb,
  modeHsl,
  modeHwb,
  modeOklch,
  modeOklab,
  modeLab,
  modeLch,
  modeP3,
  modeA98,
  modeProphoto,
  modeRec2020,
  modeXyz50,
  modeXyz65,
  modeLrgb,
])
  useMode(mode);

export type Notation = "hex" | "rgb" | "hsl" | "oklch";
export type { Color };
export const notations: Notation[] = ["hex", "rgb", "hsl", "oklch"];
export function readColor(value: string): Color | undefined {
  const text = value.trim().toLowerCase();
  const color = parse(text);
  if (!color || color.alpha !== undefined) return color;
  const node = valueParser(text).nodes[0];
  if (node?.type !== "function") return color;
  const slash = node.nodes.findIndex((part) => part.type === "div" && part.value === "/");
  const alpha =
    slash < 0 ? undefined : node.nodes.slice(slash + 1).find((part) => part.type === "word");

  return alpha?.value === "none" ? { ...color, alpha: 0 } : color;
}
export const oklch = converter("oklch");
const rgb = converter("rgb");
const hsl = converter("hsl");
export const inSrgb = inGamut("rgb");
export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const rounded = (value: number) => Number(value.toFixed(5));

export function notationOf(value: string): Notation | undefined {
  const text = value.trim().toLowerCase();
  if (text.startsWith("#")) return "hex";
  if (text.startsWith("rgb(") || text.startsWith("rgba(")) return "rgb";
  if (text.startsWith("hsl(") || text.startsWith("hsla(")) return "hsl";
  if (text.startsWith("oklch(")) return "oklch";

  return undefined;
}

export function preferredNotation(values: string[]): Notation {
  const counts = new Map<Notation, number>();
  for (const value of values) {
    const notation = notationOf(value);
    if (notation) counts.set(notation, (counts.get(notation) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);

  return ranked[0] && ranked[0][1] > (ranked[1]?.[1] ?? 0) ? ranked[0][0] : "hex";
}

export function writeColor(color: Color, notation: Notation): string {
  const alpha = color.alpha === undefined ? undefined : rounded(clamp(color.alpha));
  if (notation === "hex") {
    return (alpha !== undefined && alpha < 1 ? formatHex8(color) : formatHex(color))!;
  }

  const converted =
    notation === "oklch" ? oklch(color) : notation === "hsl" ? hsl(color) : rgb(color);
  const clean = Object.fromEntries(
    Object.entries(converted).map(([key, value]) => [
      key,
      typeof value === "number" ? rounded(value) : value,
    ]),
  ) as Color;
  clean.alpha = alpha;
  if (clean.mode !== "rgb") return formatCss(clean)!;

  const channel = (value: number | undefined) =>
    value === undefined ? "none" : rounded(clamp(value) * 255);
  const original = rgb(color);
  const channels = [original.r, original.g, original.b].map(channel).join(" ");

  return `rgb(${channels}${alpha !== undefined && alpha < 1 ? ` / ${alpha}` : ""})`;
}

export function changeColor(color: Color, change: Partial<Omit<Oklch, "mode">>): Color {
  if (Object.keys(change).every((key) => key === "alpha")) return { ...color, ...change };

  return { ...oklch(color), ...change };
}

export function contrastOn(foreground: Color, background: string): number | undefined {
  const behind = readColor(background);
  if (!behind || (behind.alpha ?? 1) < 1 || !inSrgb(behind) || !inSrgb(foreground))
    return undefined;

  return wcagContrast(blend([behind, foreground]), behind);
}
