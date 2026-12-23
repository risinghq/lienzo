import type { JSX } from "solid-js";
import { cancelMoving, letGoThere, moveOver, moving } from "../state/moving.ts";
import { hoverAt, selectAt, stopHover } from "../state/pick.ts";
import { selected } from "../state/selection.ts";
import { onCanvasWheel } from "../state/view.ts";

const SLACK = 3;

// The label of an element in the flow of its page, which drags it to another
// place in the source.
export function MoveGrip(props: { surface: HTMLElement; children: JSX.Element }) {
  function press(event: PointerEvent) {
    const target = selected();
    if (event.button !== 0 || !target) return;

    const { surface } = props;
    const listening = new AbortController();
    const { signal } = listening;
    let started = false;

    const move = (moved: PointerEvent) => {
      const far = Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY) >= SLACK;
      // Escape ends the drag before the button comes up.
      if (started ? moving() : far) moveOver(target, moved);
      started ||= far;
    };
    const release = () => {
      listening.abort();
      // The label can lie over another element, and a click there means that one.
      void (started ? letGoThere() : selectAt(target.frame, event));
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
