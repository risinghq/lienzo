import { For, Show } from "solid-js";
import { cancelDrag, drag, dragTo, drop, letGo, startDrag } from "../state/drag.ts";
import { selectAt } from "../state/pick.ts";
import { selected } from "../state/selection.ts";
import { onCanvasWheel } from "../state/view.ts";
import { draggedValue, HANDLES, isVertical, type Handle } from "./spacing.ts";

const HIT = 10;
const BAR = 4;
const SLACK = 3;

export function Handles(props: { handles: Handle[]; scale: number; surface: HTMLElement }) {
  function press(event: PointerEvent, handle: Handle) {
    const target = selected();
    const { kind, side, value } = handle;
    if (event.button !== 0 || !target) return;
    if (!startDrag({ target, kind, side, value })) return;

    const { surface, scale } = props;
    const listening = new AbortController();
    const { signal } = listening;
    let moving = false;

    const move = (moved: PointerEvent) => {
      const x = moved.clientX - event.clientX;
      const y = moved.clientY - event.clientY;
      moving ||= Math.hypot(x, y) >= SLACK;
      if (!moving) return;

      const by = (isVertical(side) ? y : x) / scale;
      dragTo(draggedValue(handle, by, moved.ctrlKey || moved.metaKey ? 1 : 4));
    };
    const end = (finish: () => Promise<void>) => () => {
      listening.abort();
      void finish();
    };
    // A handle can lie over another element, and a click there means that one.
    const release = async () => {
      if (moving) return drop();

      letGo();
      await selectAt(target.frame, event.clientX, event.clientY);
    };

    // The surface holds the pointer: a handle goes away when its box gets small.
    surface.setPointerCapture(event.pointerId);
    surface.addEventListener("pointermove", move, { signal });
    surface.addEventListener("pointerup", end(release), { signal });
    surface.addEventListener("pointercancel", end(cancelDrag), { signal });
  }

  return (
    <For each={HANDLES}>
      {({ kind, side }) => {
        const handle = () => props.handles.find((one) => one.kind === kind && one.side === side);
        const vertical = isVertical(side);
        const held = () => drag()?.kind === kind && drag()?.side === side;

        return (
          <Show when={handle()}>
            {(handle) => (
              <div
                ref={(node) => node.addEventListener("wheel", onCanvasWheel, { passive: false })}
                class="pointer-events-auto absolute flex touch-none items-center justify-center"
                classList={{ "cursor-ns-resize": vertical, "cursor-ew-resize": !vertical }}
                data-handle={`${kind}-${side}`}
                title={`Drag to set ${kind}-${side}. Hold Ctrl or ⌘ for steps of 1 px.`}
                style={{
                  left: `${handle().x}px`,
                  top: `${handle().y}px`,
                  width: `${vertical ? handle().length : HIT}px`,
                  height: `${vertical ? HIT : handle().length}px`,
                  transform: "translate(-50%, -50%)",
                }}
                onPointerDown={(event) => press(event, handle())}
              >
                <div
                  class="rounded-full border border-white"
                  classList={{
                    "bg-orange-500": kind === "margin",
                    "bg-green-600": kind === "padding",
                  }}
                  style={{
                    width: vertical ? "100%" : `${BAR}px`,
                    height: vertical ? `${BAR}px` : "100%",
                  }}
                />
                <Show when={held()}>
                  <span
                    class="absolute left-full ml-1 rounded bg-accent px-1 font-mono whitespace-nowrap text-on-accent"
                    style={{ "font-size": "10px", "line-height": "16px" }}
                  >
                    {kind}-{side} {handle().value}
                  </span>
                </Show>
              </div>
            )}
          </Show>
        );
      }}
    </For>
  );
}
