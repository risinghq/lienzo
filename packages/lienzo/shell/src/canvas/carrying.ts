import {
  cancelMoving,
  letGoThere,
  moveOver,
  moving,
  startMoving,
  type Cargo,
} from "../state/moving.ts";

const SLACK = 3;

// Follows a press that may turn into a drag of the cargo onto a page. `surface`
// takes the pointer, so its cursor shows. `pressed` runs when the pointer comes
// up where it went down.
export function carryFrom(
  event: PointerEvent,
  surface: HTMLElement,
  cargo: Cargo,
  pressed: () => void,
) {
  const listening = new AbortController();
  const { signal } = listening;
  let started = false;

  const move = (moved: PointerEvent) => {
    const far = Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY) >= SLACK;
    if (!started && far) {
      started = true;
      startMoving(cargo);
    }
    // Escape ends the drag before the button comes up.
    if (moving()) moveOver(moved, moved.altKey);
  };
  const release = (released: PointerEvent) => {
    listening.abort();
    if (started) void letGoThere(released.altKey);
    else pressed();
  };
  const cancel = () => {
    listening.abort();
    cancelMoving();
  };

  surface.setPointerCapture(event.pointerId);
  surface.addEventListener("pointermove", move, { signal });
  surface.addEventListener("pointerup", release, { signal });
  surface.addEventListener("pointercancel", cancel, { signal });
}
