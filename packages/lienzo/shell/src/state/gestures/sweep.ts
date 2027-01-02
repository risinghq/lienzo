import { createSignal } from "solid-js";
import type { Box, Rect, Ref } from "../../../../src/bridge/protocol.ts";
import { lastOnly } from "../../lib/lastOnly.ts";
import { ask } from "../frames/bridge.ts";
import { beginGesture, endGesture, type Gesture } from "./gesture.ts";
import { pointWithin, rectBetween, type Pointer } from "../frames/point.ts";
import { isSame, selectAll, selection } from "../frames/selection.ts";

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

// The sweep that the signal shows. What waited for an answer goes on only while
// its own sweep is still this one.
type Held = Gesture & { touched: ReturnType<typeof lastOnly<Rect>> };
let current: Held | undefined;

function end(held: Held) {
  if (held !== current) return;

  current = undefined;
  setSweep(undefined);
  endGesture(held);
}

export function startSweep(frame: string, from: Point, adds: boolean) {
  async function findTouched(area: Rect) {
    if (held !== current) return;

    const touched = await ask(frame, "touched", area).catch(() => undefined);
    if (!touched) return end(held);
    if (held === current) setSweep((now) => now && { ...now, touched });
  }

  const held: Held = { cancel: () => end(held), touched: lastOnly(findTouched) };
  beginGesture(held);
  current = held;
  setSweep({ frame, from, area: { ...from, width: 0, height: 0 }, adds, touched: [] });
}

export function sweepTo(pointer: Pointer) {
  const now = sweep();
  const to = now && pointWithin(now.frame, pointer);
  if (!to) return;

  const area = rectBetween(now.from, to);
  setSweep({ ...now, area });
  current?.touched.ask(area);
}

export async function endSweep() {
  const held = current;
  await held?.touched.settled();

  const now = sweep();
  if (!held || held !== current || !now) return;
  end(held);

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
  if (current) end(current);
}
