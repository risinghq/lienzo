import { followPress } from "../lib/press.ts";
import {
  cancelMoving,
  letGoThere,
  moveOver,
  moving,
  startMoving,
  type Cargo,
} from "../state/gestures/moving.ts";

// Follows a press that may turn into a drag of the cargo onto a page. `surface`
// takes the pointer, so its cursor shows. `pressed` runs when the pointer comes
// up where it went down.
export function carryFrom(
  event: PointerEvent,
  surface: HTMLElement,
  cargo: Cargo,
  pressed: () => void,
) {
  let hasStarted = false;

  const move = (moved: PointerEvent) => {
    if (!hasStarted) startMoving(cargo);
    hasStarted = true;

    // Escape ends the drag before the button comes up.
    if (moving()) moveOver(moved, moved.altKey);
  };

  followPress(event, surface, {
    move,
    release: (released, isDrag) => (isDrag ? letGoThere(released.altKey) : pressed()),
    cancel: cancelMoving,
  });
}
