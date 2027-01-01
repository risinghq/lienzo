import { createEffect, createRoot, createSignal, untrack } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { ask, tell } from "./bridge.ts";
import type { Target } from "./selection.ts";

export type Preview = { id: number; target: Target; styles: Record<string, string> };

let last = 0;
export const newPreview = () => ++last;

const [open, setOpen] = createSignal<readonly number[]>([]);

// While a page shows one, what its browser computes is the preview's and not
// the page's own.
export const isPreviewing = () => open().length > 0;

const waiting = new Set<() => void>();

// Runs `act` now, or once no page shows a preview. Asked twice meanwhile, it
// runs once. An edit's preview ends when its page has drawn the edit, so what
// waits here does not compete with the page for the server.
export function afterPreviews(act: () => void) {
  if (untrack(isPreviewing)) waiting.add(act);
  else act();
}

createRoot(() =>
  createEffect(isPreviewing, (isHeld) => {
    if (isHeld) return;

    const acts = [...waiting];
    waiting.clear();
    for (const act of acts) act();
  }),
);

export function show({ id, target, styles }: Preview, at: string[]) {
  setOpen((ids) => (ids.includes(id) ? ids : [...ids, id]));
  tell(target.frame, "preview", { id, at, styles });
}

// A result that is not ok ends it at once; otherwise it holds until the page
// shows the edit.
export async function endPreview({ id, target }: Preview, result: Result | undefined) {
  await ask(target.frame, "endPreview", {
    id,
    ref: target,
    landing: result?.ok ?? false,
  }).catch(() => null);
  setOpen((ids) => ids.filter((one) => one !== id));
}
