import { followPress } from "../lib/press.ts";
import { endArea, startArea, stopDrawing, stretchArea } from "../state/gestures/area.ts";

// Takes the pointer from the pages while the user draws an area on one. The
// overlay shows the area.
export function AreaLayer() {
  function press(event: PointerEvent & { currentTarget: HTMLElement }) {
    // The other buttons are the canvas's, as the middle one that pans.
    if (event.button !== 0 || !startArea(event)) return;

    followPress(event, event.currentTarget, {
      move: stretchArea,
      release: endArea,
      cancel: stopDrawing,
      slack: 0,
    });
  }

  return (
    <div
      class="fixed inset-0 z-10 cursor-crosshair touch-none"
      data-area-layer
      onPointerDown={press}
    />
  );
}
