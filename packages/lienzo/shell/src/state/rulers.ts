import { createSignal } from "solid-js";

const KEY = "lienzo.rulers";

// How thick a ruler is on the screen, in px.
export const RULER = 20;

const [hasRulers, setHasRulers] = createSignal(localStorage.getItem(KEY) === "on");
export { hasRulers };

export function showRulers(on: boolean) {
  setHasRulers(on);
  localStorage.setItem(KEY, on ? "on" : "off");
}

// The least room between two numbers, in px of the screen.
const APART = 60;

// The whole number of units between two marks: 1, 2 or 5, and tens of them.
export function stepAt(zoom: number): number {
  const least = APART / zoom;
  const ten = 10 ** Math.floor(Math.log10(least));
  const step = [1, 2, 5, 10].find((times) => times * ten >= least)! * ten;

  return Math.max(1, step);
}

// The marks that show on `length` px of the screen, when `origin` is where the
// ruler counts from.
export function marksOn(origin: number, length: number, zoom: number): number[] {
  const step = stepAt(zoom);
  const first = Math.floor(-origin / zoom / step);
  const last = Math.ceil((length - origin) / zoom / step);

  return Array.from({ length: last - first + 1 }, (_, at) => (first + at) * step);
}
