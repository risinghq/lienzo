import { createSignal } from "solid-js";
import { propertyOf, type Spot } from "../canvas/spacing.ts";
import { ask, tell } from "./bridge.ts";
import { isFollowed, locations, placeIn, selection, type Target } from "./selection.ts";
import { readSpacing } from "./spacing.ts";
import { setStyle } from "./writing.ts";

export type Drag = Spot & { target: Target; value: number };

// Set from the press until the page shows the written value, so the canvas
// draws the dragged value for the whole of that time.
const [drag, setDrag] = createSignal<Drag>();
export { drag };

let from: number | undefined;

export const isDragging = () => from !== undefined;

// The values that line the dragged element up with others. Empty until the page
// has answered.
let snaps: { of: Target; values: number[] } | undefined;

export const snapValues = () => snaps?.values ?? [];

async function findSnaps(start: Drag) {
  const { target, value } = start;
  const asked = { of: target, values: [] as number[] };
  snaps = asked;
  // The others change with it, so where they are now lines nothing up.
  if (selection().length > 1) return;

  asked.values = await ask(target.frame, "snaps", {
    ref: target,
    property: propertyOf(start),
    value,
  }).catch(() => []);
}

export function startDrag(start: Drag): boolean {
  if (drag()) return false;

  from = start.value;
  setDrag(start);
  void findSnaps(start);

  return true;
}

function show(shown: Drag, at: string[]) {
  tell(shown.target.frame, "preview", {
    at,
    property: propertyOf(shown),
    value: `${shown.value}px`,
  });
}

export function dragTo(value: number) {
  const now = drag();
  if (!now || !isDragging() || now.value === value) return;

  const next = { ...now, value };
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
  if (!now || !isDragging()) return;

  const moved = now.value !== from;
  from = undefined;
  const before = locations();
  const result = moved
    ? await setStyle(propertyOf(now), `${now.value}px`).catch(() => undefined)
    : undefined;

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
