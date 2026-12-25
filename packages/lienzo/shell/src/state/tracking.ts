import { createEffect, on, untrack } from "solid-js";
import type { Ref } from "../../../src/bridge/protocol.ts";
import { marks } from "./agents.ts";
import { tell } from "./bridge.ts";
import { boxesOf, setBoxes } from "./boxes.ts";
import { documents } from "./frames.ts";
import { hovered, selected, selection, type Target } from "./selection.ts";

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
    marks: marks(),
  }));

  const key = JSON.stringify(marked);
  if (!again && told.get(frame) === key) return;
  told.set(frame, key);

  tell(frame, "track", marked);
}

export function untrackFrame(frame: string) {
  told.delete(frame);
  setBoxes(frame, undefined);
}

export function followSelection() {
  createEffect(
    on(
      selection,
      () => {
        for (const frame of documents.keys()) {
          const last = boxesOf(frame);
          if (last) setBoxes(frame, { ...last, selected: null, others: [] });
        }
      },
      { defer: true },
    ),
  );

  createEffect(() => {
    hovered();
    selection();
    marks();

    for (const frame of documents.keys()) track(frame);
  });
}
