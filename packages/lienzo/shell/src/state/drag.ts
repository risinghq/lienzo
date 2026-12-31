import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { ask } from "./bridge.ts";
import { applyTogether } from "./edits.ts";
import { endPreview, newPreview, show, type Preview } from "./preview.ts";
import { isAlone, reachOf } from "./alike.ts";
import { saw } from "./problems.ts";
import { selection, type Target } from "./selection.ts";
import { setNotice } from "./notice.ts";
import { besideSize } from "./sizing.ts";
import { readSpacing } from "./spacing.ts";
import { editsOnCopy, setStyles } from "./writing.ts";

// By property, in px.
export type Values = Record<string, number>;
export type Drag = { target: Target; values: Values };

// A drag and the preview that shows it in the page.
// `alone` keeps it to the selection, and off the elements like it.
type Held = Drag & { preview: number; alone: boolean };

// Set from the press until the page shows the written values, so the canvas
// draws the dragged ones for the whole of that time. A new drag can start
// before that, and takes the place of the one that is landing.
const [drag, setDrag] = createSignal<Held>();
export { drag };

// The element that the first of several calls made.
const COPY = "$1";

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
  setDrag({ ...start, preview: newPreview(), alone: isAlone() });
  void findSnaps(start);

  return true;
}

const changed = (values: Values, since: Values) =>
  Object.entries(values).filter(([property, value]) => value !== since[property]);

const inPixels = (values: [string, number][]) =>
  Object.fromEntries(values.map(([property, value]) => [property, `${value}px`]));

function previewOf({ preview, target, values }: Held): Preview {
  const styles = inPixels(Object.entries(values));

  return { id: preview, target, styles: { ...besideSize(target.at, styles), ...styles } };
}

export function dragTo(values: Values, alone = isAlone()) {
  const now = drag();
  if (!now || !isDragging()) return;
  if (now.alone === alone && changed(values, now.values).length === 0) return;

  const next = { ...now, values, alone };
  setDrag(next);
  show(previewOf(next), reachOf(Object.keys(values), alone));
}

export function letGo() {
  if (!isDragging()) return;

  from = undefined;
  setDrag(undefined);
}

async function finish(landing: Held, result?: Result) {
  await endPreview(previewOf(landing), result);
  await readSpacing();
  if (drag() === landing) setDrag(undefined);
}

export async function drop() {
  const now = drag();
  if (!now || !from) return;

  const moved = changed(now.values, from);
  from = undefined;
  const dropped = performance.now();
  const result =
    moved.length > 0
      ? await setStyles(inPixels(moved), now.alone).catch(() => undefined)
      : undefined;

  await finish(now, result);
  if (result?.ok) saw({ shown: performance.now() - dropped });
}

// Leaves the element where it was and puts a copy of it where the drag ended.
export async function dropCopy() {
  const now = drag();
  if (!now || !from) return;

  const moved = changed(now.values, from);
  await cancelDrag();
  if (moved.length === 0) return;

  const styles = editsOnCopy(COPY, inPixels(moved));
  if (styles) {
    const copy = { name: "element.duplicate", params: { at: now.target.at } };
    await applyTogether([copy, ...styles]);
    return;
  }

  setNotice("A copy would share the rule that places this element, so both would move.");
}

export async function cancelDrag() {
  const now = drag();
  if (!now || !from) return;

  const back = { ...now, values: from };
  from = undefined;
  setDrag(back);
  await finish(back);
}
