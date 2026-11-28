import { For, onCleanup, onMount, Show } from "solid-js";
import { frames } from "../state/frames.ts";
import { setSelected } from "../state/selection.ts";
import { fit, pan, stage, view, zoomByWheel } from "../state/view.ts";
import { FrameView } from "./FrameView.tsx";
import { holding, onWindowKeyDown, onWindowKeyUp } from "./keys.ts";

// Moves the canvas with the pointer until the button is released.
function drag(event: PointerEvent) {
  const target = event.currentTarget as HTMLElement;
  const move = (moved: PointerEvent) => pan(moved.movementX, moved.movementY);
  const stop = () => target.removeEventListener("pointermove", move);

  target.setPointerCapture(event.pointerId);
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", stop, { once: true });
}

// Over the background a wheel pans. A pinch, or ctrl and wheel, zooms.
function wheel(event: WheelEvent) {
  event.preventDefault();

  if (event.ctrlKey || event.metaKey) zoomByWheel(event.clientX, event.clientY, event.deltaY);
  else pan(-event.deltaX, -event.deltaY);
}

// The surface the frames lie on. It pans and zooms as one layer.
export function Canvas() {
  let surface!: HTMLDivElement;
  let layer!: HTMLDivElement;

  // The middle button pans from anywhere on the surface. The primary button
  // pans from the background, the gap between frames included, and clears the
  // selection there.
  function press(event: PointerEvent) {
    if (event.button === 1) {
      event.preventDefault();
      drag(event);
      return;
    }

    if (event.target !== surface && event.target !== layer) return;

    setSelected(undefined);
    drag(event);
  }

  onMount(() => {
    stage.surface = surface;
    stage.layer = layer;

    window.addEventListener("keydown", onWindowKeyDown);
    window.addEventListener("keyup", onWindowKeyUp);
    surface.addEventListener("wheel", wheel, { passive: false });

    fit();
  });

  onCleanup(() => {
    window.removeEventListener("keydown", onWindowKeyDown);
    window.removeEventListener("keyup", onWindowKeyUp);
  });

  return (
    <div
      ref={surface}
      class="relative min-w-0 flex-1 overflow-hidden"
      classList={{ "cursor-grab": holding() }}
      data-surface
      onPointerDown={press}
    >
      <div
        ref={layer}
        class="fixed top-0 left-0 flex w-max items-start gap-20"
        style={{
          transform: `translate(${view().x}px, ${view().y}px) scale(${view().zoom})`,
          "transform-origin": "0 0",
        }}
      >
        <For each={frames}>{(frame) => <FrameView frame={frame} />}</For>
      </div>

      <Show when={holding()}>
        <div class="fixed inset-0 z-10 cursor-grab" onPointerDown={drag} />
      </Show>
    </div>
  );
}
