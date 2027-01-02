import type { Insets } from "../../../../src/bridge/protocol.ts";
import { draggedInset, isVertical, SIDES, type Pull } from "../../lib/spacing.ts";
import { dragTo, snapValues, type Values } from "./drag.ts";
import type { Pointer } from "../frames/point.ts";

const REACH = 5;

// Values of the selected element that follow the pointer. `scale` is that of
// the frame it is in.
export type Pulled = {
  scale: number;
  values: Values;
  // The values after a move of `by` page pixels. `alone` while Alt is held.
  after: (by: { x: number; y: number }, pull: (property: string) => Pull, alone: boolean) => Values;
};

type Held = { freely: boolean; alone: boolean };

export function pullTo(from: Pointer, to: Pointer, held: Held, { scale, after }: Pulled) {
  const by = {
    x: (to.clientX - from.clientX) / scale,
    y: (to.clientY - from.clientY) / scale,
  };
  const pull = (property: string) =>
    held.freely
      ? { step: 1, snaps: [], reach: 0 }
      : { step: 4, snaps: snapValues(property), reach: REACH / scale };

  dragTo(after(by, pull, held.alone), held.alone || undefined);
}

// The sides that place an element, moved together.
export function byInsets(insets: Insets, scale: number): Pulled {
  const sides = SIDES.flatMap((side) => {
    const value = insets[side];
    return value === undefined ? [] : [{ side, value }];
  });

  return {
    scale,
    values: Object.fromEntries(sides.map(({ side, value }) => [side, value])),
    after: ({ x, y }, pull) =>
      Object.fromEntries(
        sides.map(({ side, value }) => [
          side,
          draggedInset(side, value, isVertical(side) ? y : x, pull(side)),
        ]),
      ),
  };
}
