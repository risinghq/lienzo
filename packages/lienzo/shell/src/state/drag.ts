import { createSignal } from "solid-js";
import { propertyOf, type Spot } from "../canvas/spacing.ts";
import { ask, tell } from "./bridge.ts";
import type { Target } from "./selection.ts";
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

export function dragTo(value: number) {
  const now = drag();
  if (!now || !isDragging() || now.value === value) return;

  setDrag({ ...now, value });
  tell(now.target.frame, "preview", {
    at: now.target.at,
    property: propertyOf(now),
    value: `${value}px`,
  });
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
  const result = moved
    ? await setStyle(propertyOf(now), `${now.value}px`).catch(() => undefined)
    : undefined;

  await finish(now, result?.ok ?? false);
}

export async function cancelDrag() {
  const now = drag();
  if (!now || !isDragging()) return;

  from = undefined;
  await finish(now, false);
}
