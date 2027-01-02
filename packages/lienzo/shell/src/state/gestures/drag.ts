import { createSignal } from "solid-js";
import { ask } from "../frames/bridge.ts";
import { applyTogether } from "../source/edits.ts";
import { beginGesture, endGesture } from "./gesture.ts";
import { endPreview, landPreview, newPreview, show, type Preview } from "../source/preview.ts";
import { isAlone, reachOf } from "../source/alike.ts";
import { selection, type Target } from "../frames/selection.ts";
import { setNotice } from "../link/notice.ts";
import { besideSize } from "../source/sizing.ts";
import { readSpacing } from "../source/spacing.ts";
import { editsOnCopy, setStyles } from "../source/writing.ts";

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
const GESTURE = { cancel: cancelDrag };

export const isDragging = () => from !== undefined;

// The pointer is done with it. The page may still have to show the values.
function released() {
  from = undefined;
  endGesture(GESTURE);
}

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

  beginGesture(GESTURE);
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

  released();
  setDrag(undefined);
}

// Draws the values of the drag until the canvas has read those of the page.
async function rest(landing: Held) {
  await readSpacing();
  if (drag() === landing) setDrag(undefined);
}

export async function drop() {
  const now = drag();
  if (!now || !from) return;

  const moved = changed(now.values, from);
  released();
  if (moved.length === 0) await endPreview(previewOf(now), undefined);
  else {
    const write = () => setStyles(inPixels(moved), now.alone);
    await landPreview(previewOf(now), write).catch(() => undefined);
  }
  await rest(now);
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
  released();
  setDrag(back);
  await endPreview(previewOf(back), undefined);
  await rest(back);
}
