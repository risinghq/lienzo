import { For, onSettled, Show } from "solid-js";
import { followPress } from "../lib/press.ts";
import { isDrawing } from "../state/gestures/area.ts";
import { openForCanvas } from "../state/frames/contextMenu.ts";
import { frames } from "../state/frames/frames.ts";
import { frameGuides, marquee, marqueeFrames } from "../state/gestures/frame-drag.ts";
import {
  holding,
  onWindowKeyDown,
  onWindowKeyUp,
  onWindowPaste,
  onWindowBlur,
} from "../state/keys.ts";
import { onCanvasWheel, openView, pan, stage, view } from "../state/frames/view.ts";
import { AreaLayer } from "./AreaLayer.tsx";
import { FileDrop } from "./FileDrop.tsx";
import { FrameView } from "./FrameView.tsx";
import styles from "./Canvas.module.css";

function drag(event: PointerEvent) {
  // The canvas stays where the pan left it, however that ends.
  const stay = () => undefined;

  followPress(event, event.currentTarget as HTMLElement, {
    move: (moved) => pan(moved.movementX, moved.movementY),
    release: stay,
    cancel: stay,
    slack: 0,
  });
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

    event.preventDefault();
    if (holding()) drag(event);
    else marqueeFrames(event);
  }

  const isEmptyAt = ({ target }: Event) => target === surface || target === layer;

  function openMenu(event: MouseEvent) {
    if (!isEmptyAt(event)) return;

    event.preventDefault();
    openForCanvas(event);
  }

  onSettled(() => {
    stage.surface = surface;
    stage.layer = layer;

    window.addEventListener("keydown", onWindowKeyDown);
    window.addEventListener("keyup", onWindowKeyUp);
    window.addEventListener("paste", onWindowPaste);
    window.addEventListener("blur", onWindowBlur);
    surface.addEventListener("wheel", onCanvasWheel, { passive: false });

    openView();

    return () => {
      window.removeEventListener("keydown", onWindowKeyDown);
      window.removeEventListener("keyup", onWindowKeyUp);
      window.removeEventListener("paste", onWindowPaste);
      window.removeEventListener("blur", onWindowBlur);
    };
  });

  return (
    <div
      ref={surface}
      class={["fixed inset-0 overflow-hidden bg-ground", { "cursor-grab": holding() }]}
      data-surface
      onPointerDown={press}
      onContextMenu={openMenu}
    >
      <div
        ref={layer}
        class={styles.layer}
        style={{
          transform: `translate(${view().x}px, ${view().y}px) scale(${view().zoom})`,
          "transform-origin": "0 0",
        }}
      >
        <For each={frames}>{(frame) => <FrameView frame={frame} />}</For>

        <For each={frameGuides()}>
          {(guide) => (
            <div
              class={styles.guide}
              data-frame-guide
              style={{
                left: `${guide.x}px`,
                top: `${guide.y}px`,
                width: `${guide.width}px`,
                height: `${guide.height}px`,
                "min-width": `${1 / view().zoom}px`,
                "min-height": `${1 / view().zoom}px`,
              }}
            />
          )}
        </For>

        <Show when={marquee()}>
          {(box) => (
            <div
              class={styles.marquee}
              data-frame-marquee
              style={{
                left: `${box().x}px`,
                top: `${box().y}px`,
                width: `${box().width}px`,
                height: `${box().height}px`,
                "outline-width": `${1 / view().zoom}px`,
              }}
            />
          )}
        </Show>
      </div>

      <Show when={isDrawing()}>
        <AreaLayer />
      </Show>
      <FileDrop />

      <Show when={holding()}>
        <div class="fixed inset-0 z-10 cursor-grab" onPointerDown={drag} />
      </Show>
    </div>
  );
}
