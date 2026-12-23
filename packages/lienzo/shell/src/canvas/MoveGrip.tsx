import type { JSX } from "solid-js";
import { moving } from "../state/moving.ts";
import { hoverAt, selectAt, stopHover } from "../state/pick.ts";
import { selected } from "../state/selection.ts";
import { onCanvasWheel } from "../state/view.ts";
import { carryFrom } from "./carrying.ts";

// The label of an element in the flow of its page, which drags it to another
// place in the source.
export function MoveGrip(props: { surface: HTMLElement; children: JSX.Element }) {
  function press(event: PointerEvent) {
    const target = selected();
    if (event.button !== 0 || !target) return;

    // The label can lie over another element, and a click there means that one.
    carryFrom(event, props.surface, { target }, () => void selectAt(target.frame, event));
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
      title="Drag to move it to another place in the code."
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
