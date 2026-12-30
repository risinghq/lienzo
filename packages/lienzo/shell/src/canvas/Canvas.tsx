import { For, onCleanup, onMount, Show } from "solid-js";
import { isDrawing } from "../state/area.ts";
import { openForCanvas } from "../state/contextMenu.ts";
import { frames } from "../state/frames.ts";
import { holding, onWindowKeyDown, onWindowKeyUp, releaseKeys } from "../state/keys.ts";
import { setSelected } from "../state/selection.ts";
import { onCanvasWheel, openView, pan, stage, view } from "../state/view.ts";
import { AreaLayer } from "./AreaLayer.tsx";
import { FrameView } from "./FrameView.tsx";

function drag(event: PointerEvent) {
  const target = event.currentTarget as HTMLElement;
  const move = (moved: PointerEvent) => pan(moved.movementX, moved.movementY);
  const stop = () => target.removeEventListener("pointermove", move);

  target.setPointerCapture(event.pointerId);
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", stop, { once: true });
}

export function Canvas() {
  let surface!: HTMLDivElement;
  let layer!: HTMLDivElement;

  function press(event: PointerEvent) {
    if (event.button === 1) {
      event.preventDefault();
      drag(event);
      return;
    }

    if (event.button !== 0 || !isEmptyAt(event)) return;

    setSelected(undefined);
    drag(event);
  }

  const isEmptyAt = ({ target }: Event) => target === surface || target === layer;

  function openMenu(event: MouseEvent) {
    if (!isEmptyAt(event)) return;

    event.preventDefault();
    openForCanvas(event);
  }

  onMount(() => {
    stage.surface = surface;
    stage.layer = layer;

    window.addEventListener("keydown", onWindowKeyDown);
    window.addEventListener("keyup", onWindowKeyUp);
    window.addEventListener("blur", releaseKeys);
    surface.addEventListener("wheel", onCanvasWheel, { passive: false });

    openView();
  });

  onCleanup(() => {
    window.removeEventListener("keydown", onWindowKeyDown);
    window.removeEventListener("keyup", onWindowKeyUp);
    window.removeEventListener("blur", releaseKeys);
  });

  return (
    <div
      ref={surface}
      class="fixed inset-0 overflow-hidden bg-ground"
      classList={{ "cursor-grab": holding() }}
      data-surface
      onPointerDown={press}
      onContextMenu={openMenu}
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

      <Show when={isDrawing()}>
        <AreaLayer />
      </Show>

      <Show when={holding()}>
        <div class="fixed inset-0 z-10 cursor-grab" onPointerDown={drag} />
      </Show>
    </div>
  );
}
