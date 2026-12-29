import { worked } from "./sum.ts";

type Typed = { value: string } | { refused: string };

const BARE = /^[-+]?(?:\d+\.?\d*|\.\d+)$/;
const AMOUNT = /^([-+]?(?:\d+\.?\d*|\.\d+))(%|[a-z]*)$/i;

// What a build tool resolves, and the browser would refuse: Sass and Less
// variables, and the functions of Tailwind.
const OF_BUILD = /[$@]|#\{|\btheme\(|--[\w-]+\(/;

const unitOf = (value: string) => AMOUNT.exec(value.trim())?.[2] ?? "";

// `8 16` as `8px 16px`. A zero needs no unit.
function withUnits(value: string, unit: string): string {
  return value
    .split(/\s+/)
    .map((part) => (BARE.test(part) && Number(part) !== 0 ? `${part}${unit}` : part))
    .join(" ");
}

const TRACKS = /^grid-template-(columns|rows)$/;
const EQUAL = /^repeat\((\d+), *(.+)\)$/;

// `3` columns, as three that share the width and shrink under what they hold.
const tracks = (property: string, value: string) =>
  TRACKS.test(property) && /^[1-9]\d*$/.test(value) ? `repeat(${value}, minmax(0, 1fr))` : value;

const takes = (property: string, value: string) =>
  CSS.supports(property, value.replace(/\s*!important$/, ""));

// The value a draft stands for. The browser says what the property takes, so
// `20` is `20px` for a width and stays a number for a line height.
export function typed(property: string, draft: string, current: string): Typed {
  const value = worked(draft, current).trim();
  const isKnown = takes(property, "initial");
  if (!isKnown || OF_BUILD.test(value)) return { value };

  const unit = unitOf(current) || "px";
  const candidates = [tracks(property, value), value, withUnits(value, unit), worked(value, "0px")];
  const taken = candidates.find((candidate) => takes(property, candidate));

  return taken === undefined
    ? { refused: `${property} does not take “${value}”` }
    : { value: taken };
}

export type Pace = { shiftKey: boolean; altKey: boolean };

const FINE = ["em", "rem", "lh", "ch"];

function stepOf(property: string, unit: string): number {
  if (property === "opacity") return unit === "%" ? 1 : 0.01;
  if (property === "font-weight") return 100;
  if (property === "line-height" && unit === "") return 0.1;

  return FINE.includes(unit) ? 0.1 : 1;
}

function within(property: string, amount: number, unit: string): number {
  if (property !== "opacity") return amount;

  return Math.min(unit === "%" ? 100 : 1, Math.max(0, amount));
}

// The amount a number of steps away, ten times as far with Shift and a tenth
// with Alt, or nothing for a value that is no amount or cannot go there.
export function stepped(
  property: string,
  value: string,
  steps: number,
  { shiftKey, altKey }: Pace,
): string | undefined {
  const equal = TRACKS.test(property) && EQUAL.exec(value.trim());
  if (equal) return `repeat(${Math.max(1, Number(equal[1]) + steps)}, ${equal[2]})`;

  const amount = AMOUNT.exec(value.trim());
  if (!amount) return undefined;

  const [, number, unit = ""] = amount;
  const isWeight = property === "font-weight";
  const pace = isWeight ? 1 : shiftKey ? 10 : altKey ? 0.1 : 1;
  const next = within(property, Number(number) + steps * pace * stepOf(property, unit), unit);
  const text = `${Number(next.toFixed(4))}${unit}`;

  return takes(property, text) ? text : undefined;
}
