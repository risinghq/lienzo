import { createSignal } from "solid-js";
import { ask, tell } from "./bridge.ts";
import { isFollowed, locations, placeIn, selection, type Target } from "./selection.ts";
import { readSpacing } from "./spacing.ts";
import { setStyles } from "./writing.ts";

// By property, in px.
export type Values = Record<string, number>;
export type Drag = { target: Target; values: Values };

// Set from the press until the page shows the written values, so the canvas
// draws the dragged ones for the whole of that time.
const [drag, setDrag] = createSignal<Drag>();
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
  if (drag()) return false;

  from = start.values;
  setDrag(start);
  void findSnaps(start);

  return true;
}

const changed = (values: Values, since: Values) =>
  Object.entries(values).filter(([property, value]) => value !== since[property]);

const inPixels = (values: [string, number][]) =>
  Object.fromEntries(values.map(([property, value]) => [property, `${value}px`]));

function show({ target, values }: Drag, at: string[]) {
  tell(target.frame, "preview", { at, styles: inPixels(Object.entries(values)) });
}

export function dragTo(values: Values) {
  const now = drag();
  if (!now || !isDragging() || changed(values, now.values).length === 0) return;

  const next = { ...now, values };
  setDrag(next);
  show(next, locations());
}

export function letGo() {
  if (!isDragging()) return;

  from = undefined;
  setDrag(undefined);
}

async function finish({ target }: Drag, landing: boolean) {
  await ask(target.frame, "endPreview", { ref: target, landing }).catch(() => null);
  await readSpacing();
  setDrag(undefined);
}

export async function drop() {
  const now = drag();
  if (!now || !from) return;

  const moved = changed(now.values, from);
  from = undefined;
  const before = locations();
  const result =
    moved.length > 0 ? await setStyles(inPixels(moved)).catch(() => undefined) : undefined;

  await finish(result?.ok ? landingOf(now, before, result.data) : now, result?.ok ?? false);
}

// The page names the elements by their new locations once it shows the edit, so
// the preview has to hold on both.
function landingOf(dropped: Drag, before: string[], data: unknown): Drag {
  if (!isFollowed(data)) return dropped;

  const { target } = dropped;
  const after = before.flatMap((at) => placeIn(data.moved, at) ?? []);
  if (after.some((at) => !before.includes(at))) show(dropped, [...new Set([...before, ...after])]);

  return { ...dropped, target: { ...target, at: placeIn(data.moved, target.at) ?? target.at } };
}

export async function cancelDrag() {
  const now = drag();
  if (!now || !isDragging()) return;

  from = undefined;
  await finish(now, false);
}
