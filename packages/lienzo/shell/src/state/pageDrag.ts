import type { Events, Ref } from "../../../src/bridge/protocol.ts";
import { byInsets, pullTo } from "../canvas/pulling.ts";
import { cancelDrag, drop, isDragging, startDrag } from "./drag.ts";
import { cancelMoving, letGoThere, moveOver, moving, startMoving } from "./moving.ts";
import { pointerAt, scaleOf, type Pointer } from "./point.ts";
import { isSame, selected, selection, setHovered, type Target } from "./selection.ts";
import { spacing } from "./spacing.ts";
import { cancelSweep, endSweep, startSweep, sweep, sweepTo } from "./sweep.ts";
import { writable } from "./writing.ts";

// What a drag that began in a page does. Escape can end it before the button
// comes up, and then the rest of the drag does nothing.
type Following = {
  move(pointer: Pointer, freely: boolean): void;
  end(): unknown;
  cancel(): unknown;
};

let following: Following | undefined;

// The selected element, when the press was on it or on something in it. The
// outermost element of a page has no other place to go to.
function heldBy(frame: string, path: Ref[]): Target | undefined {
  const target = selected();
  if (!target || selection().length > 1) return undefined;

  return path.slice(0, -1).some((ref) => isSame(target, { frame, ...ref })) ? target : undefined;
}

// An element its insets place moves freely, as by its label.
function moveFreely(target: Target, from: Pointer): Following | undefined {
  const insets = writable() ? (spacing()?.insets ?? {}) : {};
  if (Object.keys(insets).length === 0) return undefined;

  const pulled = byInsets(insets, scaleOf(target.frame));
  if (!startDrag({ target, values: pulled.values })) return undefined;

  return {
    move: (pointer, freely) => isDragging() && pullTo(from, pointer, freely, pulled),
    end: drop,
    cancel: cancelDrag,
  };
}

function moveInCode(target: Target): Following {
  startMoving({ target });

  return {
    move: (pointer) => moving() && moveOver(pointer),
    end: letGoThere,
    cancel: cancelMoving,
  };
}

function sweepFrom(frame: string, from: { x: number; y: number }, adds: boolean): Following {
  startSweep(frame, from, adds);

  return { move: (pointer) => sweep() && sweepTo(pointer), end: endSweep, cancel: cancelSweep };
}

export function dragged(frame: string, drag: Events["drag"]) {
  if (drag.phase === "start") {
    const { x, y, path, add } = drag;
    const held = add ? undefined : heldBy(frame, path);
    setHovered(undefined);
    following = held
      ? (moveFreely(held, pointerAt(frame, { x, y })) ?? moveInCode(held))
      : sweepFrom(frame, { x, y }, add);
    return;
  }

  if (drag.phase === "move") {
    following?.move(pointerAt(frame, drag), drag.freely);
    return;
  }

  if (drag.phase === "end") void following?.end();
  else void following?.cancel();
  following = undefined;
}
