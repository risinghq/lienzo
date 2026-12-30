import { createSignal } from "solid-js";
import type { Box, Rect, Ref } from "../../../src/bridge/protocol.ts";
import { ask } from "./bridge.ts";
import { pointWithin, rectBetween, type Pointer } from "./point.ts";
import { isSame, selectAll, selection } from "./selection.ts";

type Point = { x: number; y: number };

// An area pulled over a page to select what it touches, with the elements it
// touches now. The selection changes when it ends, so Escape leaves it as it
// was. `adds` keeps what is selected already.
export type Sweep = {
  frame: string;
  from: Point;
  area: Rect;
  adds: boolean;
  touched: { ref: Ref; box: Box }[];
};

const [sweep, setSweep] = createSignal<Sweep>();
export { sweep };

let latest: Rect | undefined;
let asking: Promise<void> | undefined;

// The page answers one question at a time, and only the last area counts.
async function findTouched() {
  for (let now = sweep(); latest && now; now = sweep()) {
    const { frame, from } = now;
    const area = latest;
    latest = undefined;

    const touched = await ask(frame, "touched", area);
    setSweep((current) => (current?.from === from ? { ...current, touched } : current));
  }
}

export function startSweep(frame: string, from: Point, adds: boolean) {
  setSweep({ frame, from, area: { ...from, width: 0, height: 0 }, adds, touched: [] });
}

export function sweepTo(pointer: Pointer) {
  const now = sweep();
  const to = now && pointWithin(now.frame, pointer);
  if (!to) return;

  latest = rectBetween(now.from, to);
  setSweep({ ...now, area: latest });
  asking ??= findTouched()
    .catch(cancelSweep)
    .finally(() => (asking = undefined));
}

export async function endSweep() {
  const ending = sweep()?.from;
  await asking;

  const now = sweep();
  if (!now || now.from !== ending) return;
  setSweep(undefined);

  const { frame, adds, touched } = now;
  const found = touched.map(({ ref }) => ({ frame, ...ref }));
  // A selection holds stamped elements of one frame.
  const kept = selection().filter(
    (one) =>
      adds && one.frame === frame && one.at !== "" && !found.some((other) => isSame(one, other)),
  );
  selectAll([...kept, ...found]);
}

export function cancelSweep() {
  latest = undefined;
  setSweep(undefined);
}
