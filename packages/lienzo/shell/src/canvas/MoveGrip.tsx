import type { JSX } from "@solidjs/web";
import { moving } from "../state/gestures/moving.ts";
import { hoverAt, selectAt, stopHover } from "../state/frames/pick.ts";
import { selected, selection } from "../state/frames/selection.ts";
import { onCanvasWheel } from "../state/frames/view.ts";
import { carryFrom } from "./carrying.ts";

// The label of an element in the flow of its page, which drags the selection to
// another place in the source.
export function MoveGrip(props: { surface: HTMLElement; children: JSX.Element }) {
  function press(event: PointerEvent) {
    const target = selected();
    if (event.button !== 0 || !target) return;

    // The label can lie over another element, and a click there means that one.
    const press = () => void selectAt(target.frame, event);
    carryFrom(event, props.surface, { targets: selection() }, press);
  }

  function point(event: PointerEvent) {
    const target = selected();
    if (target && !moving()) void hoverAt(target.frame, event);
  }

  return (
    <span
      ref={(node) => node.addEventListener("wheel", onCanvasWheel, { passive: false })}
      class="pointer-events-auto cursor-grab touch-none"
      data-handle="place"
      title="Drag to move it to another place in the code. Hold Alt to copy it there."
      onPointerDown={press}
      // The label can appear under a pointer that stays still.
      onPointerEnter={point}
      onPointerMove={point}
      onPointerLeave={stopHover}
    >
      {props.children}
    </span>
  );
}
