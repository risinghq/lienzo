import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { ask } from "./bridge.ts";
import { endPreview, newPreview, show, type Preview } from "./preview.ts";
import { locations, selection, type Target } from "./selection.ts";
import { readSpacing } from "./spacing.ts";
import { setStyles } from "./writing.ts";

// By property, in px.
export type Values = Record<string, number>;
export type Drag = { target: Target; values: Values };

// A drag and the preview that shows it in the page.
type Held = Drag & { preview: number };

// Set from the press until the page shows the written values, so the canvas
// draws the dragged ones for the whole of that time. A new drag can start
// before that, and takes the place of the one that is landing.
const [drag, setDrag] = createSignal<Held>();
export { drag };

let from: Values | undefined;

export const isDragging = () => from !== undefined;

// The values that line the dragged element up with others. Empty until the page
// has answered.
let snaps: { of: Target; values: Record<string, number[]> } | undefined;

export const snapValues = (property: string) => snaps?.values[property] ?? [];

async function findSnaps({ target, values }: Drag) {
  const asked = { of: target, values: {} as Record<string, number[]> };
  snaps = asked;
  // The others change with it, so where they are now lines nothing up.
  if (selection().length > 1) return;

  asked.values = await ask(target.frame, "snaps", { ref: target, values }).catch(() => ({}));
}

export function startDrag(start: Drag): boolean {
  if (isDragging()) return false;

  from = start.values;
  setDrag({ ...start, preview: newPreview() });
  void findSnaps(start);

  return true;
}

const changed = (values: Values, since: Values) =>
  Object.entries(values).filter(([property, value]) => value !== since[property]);

const inPixels = (values: [string, number][]) =>
  Object.fromEntries(values.map(([property, value]) => [property, `${value}px`]));

const previewOf = ({ preview, target, values }: Held): Preview => ({
  id: preview,
  target,
  styles: inPixels(Object.entries(values)),
});

export function dragTo(values: Values) {
  const now = drag();
  if (!now || !isDragging() || changed(values, now.values).length === 0) return;

  const next = { ...now, values };
  setDrag(next);
  show(previewOf(next), locations());
}

export function letGo() {
  if (!isDragging()) return;

  from = undefined;
  setDrag(undefined);
}

async function finish(landing: Held, before: string[], result?: Result) {
  await endPreview(previewOf(landing), before, result);
  await readSpacing();
  if (drag() === landing) setDrag(undefined);
}

export async function drop() {
  const now = drag();
  if (!now || !from) return;

  const moved = changed(now.values, from);
  from = undefined;
  const before = locations();
  const result =
    moved.length > 0 ? await setStyles(inPixels(moved)).catch(() => undefined) : undefined;

  await finish(now, before, result);
}

export async function cancelDrag() {
  const now = drag();
  if (!now || !from) return;

  const back = { ...now, values: from };
  from = undefined;
  setDrag(back);
  await finish(back, locations());
}
