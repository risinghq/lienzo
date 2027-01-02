import type { Events, Ref } from "../../../../src/bridge/protocol.ts";
import { cancelDrag, drop, dropCopy, isDragging, startDrag } from "./drag.ts";
import { cancelMoving, letGoThere, moveOver, moving, startMoving } from "./moving.ts";
import { pointerAt, scaleOf, type Pointer } from "../frames/point.ts";
import { byInsets, pullTo } from "./pulling.ts";
import { isSame, selection, setHovered, type Target } from "../frames/selection.ts";
import { spacing } from "../source/spacing.ts";
import { cancelSweep, endSweep, startSweep, sweep, sweepTo } from "./sweep.ts";
import { writable } from "../source/writing.ts";

// What a drag that began in a page does. Escape can end it before the button
// comes up, and then the rest of the drag does nothing.
type Following = {
  move(pointer: Pointer, held: { freely: boolean; copies: boolean }): void;
  end(copies: boolean): unknown;
  cancel(): unknown;
};

let following: (Following & { frame: string }) | undefined;

// Whether the press was on a selected element or on something in one. The
// outermost element of a page has no other place to go to.
const isHeld = (frame: string, path: Ref[]) =>
  path.slice(0, -1).some((ref) => selection().some((one) => isSame(one, { frame, ...ref })));

// An element its insets place moves freely, as by its label.
function moveFreely([target, ...others]: Target[], from: Pointer): Following | undefined {
  if (!target || others.length > 0) return undefined;

  const insets = writable() ? (spacing()?.insets ?? {}) : {};
  if (Object.keys(insets).length === 0) return undefined;

  const pulled = byInsets(insets, scaleOf(target.frame));
  if (!startDrag({ target, values: pulled.values })) return undefined;

  return {
    move: (pointer, { freely }) =>
      isDragging() && pullTo(from, pointer, { freely, alone: false }, pulled),
    end: (copies) => (copies ? dropCopy() : drop()),
    cancel: cancelDrag,
  };
}

function moveInCode(targets: Target[]): Following {
  startMoving({ targets });

  return {
    move: (pointer, { copies }) => moving() && moveOver(pointer, copies),
    end: letGoThere,
    cancel: cancelMoving,
  };
}

function sweepFrom(frame: string, from: { x: number; y: number }, adds: boolean): Following {
  startSweep(frame, from, adds);

  return { move: (pointer) => sweep() && sweepTo(pointer), end: endSweep, cancel: cancelSweep };
}

// The page that told of the drag stopped or loaded again, so it will not tell
// of the end.
export function leaveDrag(frame: string) {
  if (following?.frame !== frame) return;

  void following.cancel();
  following = undefined;
}

export function dragged(frame: string, drag: Events["drag"]) {
  if (drag.phase === "start") {
    const { x, y, path, add } = drag;
    const held = selection();
    setHovered(undefined);
    const begun =
      !add && isHeld(frame, path)
        ? (moveFreely(held, pointerAt(frame, { x, y })) ?? moveInCode(held))
        : sweepFrom(frame, { x, y }, add);
    following = { ...begun, frame };
    return;
  }

  if (drag.phase === "move") {
    following?.move(pointerAt(frame, drag), drag);
    return;
  }

  if (drag.phase === "end") void following?.end(drag.copies);
  else void following?.cancel();
  following = undefined;
}
