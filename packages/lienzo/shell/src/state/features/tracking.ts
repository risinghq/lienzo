import { createEffect, untrack } from "solid-js";
import type { Ref } from "../../../../src/bridge/protocol.ts";
import { marks } from "./agents.ts";
import { alike, isAlone } from "../source/alike.ts";
import { tell } from "../frames/bridge.ts";
import { boxesOf, setBoxes } from "../frames/boxes.ts";
import { documents } from "../frames/frames.ts";
import { hovered, selected, selection, type Target } from "../frames/selection.ts";

const told = new Map<string, string>();

const refOf = (target: Target | undefined, frame: string): Ref | null =>
  target?.frame === frame ? { at: target.at, index: target.index } : null;

export function track(frame: string, again = false) {
  const marked = untrack(() => ({
    hover: refOf(hovered(), frame),
    selected: refOf(selected(), frame),
    others: selection()
      .slice(0, -1)
      .flatMap((target) => refOf(target, frame) ?? []),
    alike: isAlone() ? [] : alike().flatMap((target) => refOf(target, frame) ?? []),
    marks: marks(),
  }));

  const key = JSON.stringify(marked);
  if (!again && told.get(frame) === key) return;
  told.set(frame, key);

  tell(frame, "track", marked);
}

// The picture that stands for a page shows it from its top, so its pins go
// where they are on a page that is not scrolled.
export function untrackFrame(frame: string) {
  told.delete(frame);

  const last = untrack(() => boxesOf(frame));
  if (!last) return;

  const { scroll } = last;
  const marks = last.marks.map(({ ref, box }) => ({
    ref,
    box: { ...box, x: box.x + scroll.x, y: box.y + scroll.y },
  }));
  setBoxes(frame, {
    hover: null,
    selected: null,
    others: [],
    alike: [],
    marks,
    gaps: [],
    guides: [],
    scroll: { x: 0, y: 0 },
  });
}

export function followSelection() {
  createEffect(
    selection,
    () => {
      for (const frame of documents.keys()) {
        const last = untrack(() => boxesOf(frame));
        if (last) setBoxes(frame, { ...last, selected: null, others: [], alike: [] });
      }
    },
    { defer: true },
  );

  const followed = () => [hovered(), selection(), alike(), isAlone(), marks()];
  createEffect(followed, () => {
    for (const frame of documents.keys()) track(frame);
  });
}
