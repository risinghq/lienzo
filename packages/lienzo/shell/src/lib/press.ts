// A press that goes this far, in px of the screen, is a drag and not a click.
const SLACK = 3;

type Press = {
  // From the moment the press is a drag.
  move(event: PointerEvent): void;
  // `isDrag` is false when the pointer came up where it went down.
  release(event: PointerEvent, isDrag: boolean): unknown;
  // The browser took the pointer, or the window lost the focus.
  cancel(): unknown;
  slack?: number;
};

// Follows a press until the pointer comes up. `surface` takes the pointer, so
// it has to stay in the page that long. Returns what stops listening to it.
export function followPress(
  event: PointerEvent,
  surface: HTMLElement,
  { move, release, cancel, slack = SLACK }: Press,
): () => void {
  const listening = new AbortController();
  const { signal } = listening;
  let isDrag = slack === 0;

  const stop = () => {
    listening.abort();
    if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
  };

  const moved = (now: PointerEvent) => {
    isDrag ||= Math.hypot(now.clientX - event.clientX, now.clientY - event.clientY) >= slack;
    if (isDrag) move(now);
  };
  const released = (now: PointerEvent) => {
    stop();
    void release(now, isDrag);
  };
  const cancelled = () => {
    stop();
    void cancel();
  };

  surface.setPointerCapture(event.pointerId);
  surface.addEventListener("pointermove", moved, { signal });
  surface.addEventListener("pointerup", released, { signal });
  surface.addEventListener("pointercancel", cancelled, { signal });
  surface.addEventListener("lostpointercapture", cancelled, { signal });
  window.addEventListener("blur", cancelled, { signal });

  return stop;
}
