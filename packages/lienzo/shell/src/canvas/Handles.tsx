import { For, Show } from "solid-js";
import { cancelDrag, drag, dragTo, drop, letGo, snapValues, startDrag } from "../state/drag.ts";
import { selectAt } from "../state/pick.ts";
import { selected } from "../state/selection.ts";
import { onCanvasWheel } from "../state/view.ts";
import { draggedValue, HANDLES, isVertical, propertyOf, type Handle } from "./spacing.ts";

const HIT = 10;
const BAR = 4;
const SLACK = 3;
const REACH = 5;

export function Handles(props: { handles: Handle[]; scale: number; surface: HTMLElement }) {
  function press(event: PointerEvent, handle: Handle) {
    const target = selected();
    if (event.button !== 0 || !target) return;
    if (!startDrag({ ...handle, target })) return;

    const { surface, scale } = props;
    const listening = new AbortController();
    const { signal } = listening;
    let moving = false;

    const move = (moved: PointerEvent) => {
      const x = moved.clientX - event.clientX;
      const y = moved.clientY - event.clientY;
      moving ||= Math.hypot(x, y) >= SLACK;
      if (!moving) return;

      const by = (isVertical(handle.side) ? y : x) / scale;
      const freely = moved.ctrlKey || moved.metaKey;
      const pull = freely ? { step: 1 } : { step: 4, snaps: snapValues(), reach: REACH / scale };
      dragTo(draggedValue(handle, by, pull));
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
      {(spot) => {
        const { kind } = spot;
        const property = propertyOf(spot);
        const handle = () => props.handles.find((one) => propertyOf(one) === property);
        const vertical = isVertical(spot.side);
        const held = () => {
          const now = drag();
          return now && propertyOf(now) === property;
        };

        return (
          <Show when={handle()}>
            {(handle) => (
              <div
                ref={(node) => node.addEventListener("wheel", onCanvasWheel, { passive: false })}
                class="pointer-events-auto absolute flex touch-none items-center justify-center"
                classList={{ "cursor-ns-resize": vertical, "cursor-ew-resize": !vertical }}
                data-handle={property}
                title={`Drag to set ${property}. Hold Ctrl or ⌘ for steps of 1 px and no snapping.`}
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
                  class="rounded-full border"
                  classList={{
                    "border-white": kind !== "size",
                    "border-accent": kind === "size",
                    "bg-orange-500": kind === "margin",
                    "bg-green-600": kind === "padding",
                    "bg-fuchsia-600": kind === "gap",
                    "bg-white": kind === "size",
                  }}
                  style={{
                    width: vertical ? "100%" : `${BAR}px`,
                    height: vertical ? `${BAR}px` : "100%",
                  }}
                />
                <Show when={held()}>
                  <span
                    class="absolute rounded bg-accent px-1 font-mono whitespace-nowrap text-on-accent"
                    classList={{
                      "right-full mr-1": kind === "size",
                      "left-full ml-1": kind !== "size",
                    }}
                    style={{ "font-size": "10px", "line-height": "16px" }}
                  >
                    {property} {handle().value}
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
