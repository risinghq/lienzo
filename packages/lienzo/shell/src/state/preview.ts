import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { ask, tell } from "./bridge.ts";
import { isFollowed, placeIn, type Target } from "./selection.ts";

export type Preview = { id: number; target: Target; styles: Record<string, string> };

let last = 0;
export const newPreview = () => ++last;

const [open, setOpen] = createSignal<readonly number[]>([]);

// While a page shows one, what its browser computes is the preview's and not
// the page's own.
export const isPreviewing = () => open().length > 0;

export function show({ id, target, styles }: Preview, at: string[]) {
  setOpen((ids) => (ids.includes(id) ? ids : [...ids, id]));
  tell(target.frame, "preview", { id, at, styles });
}

// `before` is where the edited elements were when it was shown. A result that
// is not ok ends it at once; otherwise it holds until the page shows the edit.
export async function endPreview(preview: Preview, before: string[], result: Result | undefined) {
  const target = result?.ok ? landingOf(preview, before, result.data) : preview.target;

  await ask(target.frame, "endPreview", {
    id: preview.id,
    ref: target,
    landing: result?.ok ?? false,
  }).catch(() => null);
  setOpen((ids) => ids.filter((id) => id !== preview.id));
}

// The page names the elements by their new locations once it shows the edit, so
// the preview has to hold on both.
function landingOf(preview: Preview, before: string[], data: unknown): Target {
  const { target } = preview;
  if (!isFollowed(data)) return target;

  const after = before.flatMap((at) => placeIn(data.moved, at) ?? []);
  if (after.some((at) => !before.includes(at))) show(preview, [...new Set([...before, ...after])]);

  return { ...target, at: placeIn(data.moved, target.at) ?? target.at };
}
