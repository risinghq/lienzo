import type { Events } from "./protocol.ts";

// In screen px, so it is the same at every zoom.
const SLACK = 3;

type Point = { x: number; y: number };
type Pressed = { from: Point; screen: Point; add: boolean };

const onPage = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });

// Tells the canvas of a drag of the primary button, wherever the pointer goes:
// the browser keeps sending it here until the button comes up. A drag starts
// where the button went down, as `starts` allows it.
export function dragsIn(
  tell: (drag: Events["drag"]) => void,
  starts: (event: PointerEvent) => boolean,
  pathAt: (point: Point) => Extract<Events["drag"], { phase: "start" }>["path"],
) {
  let pressed: Pressed | undefined;
  let isDrag = false;

  function press(event: PointerEvent) {
    isDrag = false;
    pressed =
      event.button === 0 && event.pointerType !== "touch" && starts(event)
        ? {
            from: onPage(event),
            screen: { x: event.screenX, y: event.screenY },
            add: event.shiftKey,
          }
        : undefined;
  }

  function move(event: PointerEvent) {
    if (!pressed) return;
    if (!(event.buttons & 1)) return cancel();

    if (!isDrag) {
      const { from, screen, add } = pressed;
      if (Math.hypot(event.screenX - screen.x, event.screenY - screen.y) < SLACK) return;

      isDrag = true;
      tell({ phase: "start", ...from, path: pathAt(from), add });
    }
    tell({
      phase: "move",
      ...onPage(event),
      freely: event.ctrlKey || event.metaKey,
      copies: event.altKey,
    });
  }

  function end(event: PointerEvent) {
    if (pressed && isDrag) tell({ phase: "end", copies: event.altKey });
    pressed = undefined;
  }

  function cancel() {
    if (pressed && isDrag) tell({ phase: "cancel" });
    pressed = undefined;
  }

  document.addEventListener("pointerdown", press, true);
  document.addEventListener("pointermove", move, true);
  document.addEventListener("pointerup", end, true);
  document.addEventListener("pointercancel", cancel, true);

  return {
    // Whether the last press became a drag, whose click means nothing.
    get wasDrag() {
      return isDrag;
    },
  };
}
