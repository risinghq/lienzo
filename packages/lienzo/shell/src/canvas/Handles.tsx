import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { Insets } from "../../../src/bridge/protocol.ts";
import { evenly, facing } from "../state/alike.ts";
import { cancelDrag, drag, drop, dropCopy, letGo, startDrag } from "../state/drag.ts";
import { selectAt } from "../state/pick.ts";
import { selected } from "../state/selection.ts";
import { onCanvasWheel } from "../state/view.ts";
import { byInsets, pullTo, type Pulled } from "./pulling.ts";
import {
  draggedValue,
  HANDLES,
  isVertical,
  propertyOf,
  type Handle,
  type Pull,
} from "./spacing.ts";

const HIT = 10;
const BAR = 3;
const SIZE_BAR = 5;
const SLACK = 3;

// `copy` ends a drag that Alt was held for when the pointer came up.
function press(event: PointerEvent, surface: HTMLElement, pulled: Pulled, copy = drop) {
  const target = selected();
  if (event.button !== 0 || !target) return;
  if (!startDrag({ target, values: pulled.values })) return;

  const listening = new AbortController();
  const { signal } = listening;
  let moving = false;

  const move = (moved: PointerEvent) => {
    const far = Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY);
    moving ||= far >= SLACK;
    const held = { freely: moved.ctrlKey || moved.metaKey, alone: moved.altKey };
    if (moving) pullTo(event, moved, held, pulled);
  };
  const end = (finish: (ended: PointerEvent) => Promise<void>) => (ended: PointerEvent) => {
    listening.abort();
    void finish(ended);
  };
  // A handle can lie over another element, and a click there means that one.
  const release = async (released: PointerEvent) => {
    if (moving) return released.altKey ? copy() : drop();

    letGo();
    await selectAt(target.frame, event);
  };

  // The surface holds the pointer: a handle goes away when its box gets small.
  surface.setPointerCapture(event.pointerId);
  surface.addEventListener("pointermove", move, { signal });
  surface.addEventListener("pointerup", end(release), { signal });
  surface.addEventListener("pointercancel", end(cancelDrag), { signal });
}

const ALONE = "Hold Alt to change only this side of this element.";
const FREELY = "Hold Ctrl or ⌘ for steps of 1 px and no snapping.";

// Beside the element and not over it: a click inside has to reach what it holds.
export function Grip(props: {
  insets: Insets;
  scale: number;
  surface: HTMLElement;
  children: JSX.Element;
}) {
  return (
    <span
      ref={(node) => node.addEventListener("wheel", onCanvasWheel, { passive: false })}
      class="pointer-events-auto flex cursor-move touch-none items-center gap-1"
      data-handle="position"
      title={`Drag to move. Hold Alt to move a copy. ${FREELY}`}
      onPointerDown={(event) =>
        press(event, props.surface, byInsets(props.insets, props.scale), dropCopy)
      }
    >
      <svg
        width="8"
        height="8"
        viewBox="0 0 8 8"
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path d="M4 .5v7M.5 4h7M3 1.5l1-1 1 1M3 6.5l1 1 1-1M1.5 3l-1 1 1 1M6.5 3l1 1-1 1" />
      </svg>
      {props.children}
    </span>
  );
}

export function Handles(props: { handles: Handle[]; scale: number; surface: HTMLElement }) {
  function pressHandle(event: PointerEvent, handle: Handle) {
    const property = propertyOf(handle);
    const across = facing(property);
    const pair = evenly(property);
    const both = (value: number) => Object.fromEntries(pair.map((one) => [one, value]));

    // Where the page lines something up holds for one side that moves, and not
    // for two. A side on its own is drawn to the value across from it.
    function pullOf(found: Pull, alone: boolean): Pull {
      if (found.reach === 0) return found;
      if (pair.length > 1 && !alone) return { ...found, snaps: [] };

      return across ? { ...found, snaps: [...found.snaps, across.value] } : found;
    }

    press(event, props.surface, {
      scale: props.scale,
      values: both(handle.value),
      after: ({ x, y }, pull, alone) => {
        const by = isVertical(handle.side) ? y : x;
        const value = draggedValue(handle, by, pullOf(pull(property), alone));

        return alone ? { ...both(handle.value), [property]: value } : both(value);
      },
    });
  }

  return (
    <For each={HANDLES}>
      {(spot) => {
        const { kind } = spot;
        const property = propertyOf(spot);
        const handle = () => props.handles.find((one) => propertyOf(one) === property);
        const vertical = isVertical(spot.side);
        const thickness = kind === "size" ? SIZE_BAR : BAR;
        const held = () => drag()?.values[property] !== undefined;

        return (
          <Show when={handle()}>
            {(handle) => (
              <div
                ref={(node) => node.addEventListener("wheel", onCanvasWheel, { passive: false })}
                class={[
                  "group pointer-events-auto absolute flex touch-none items-center justify-center",
                  { "cursor-ns-resize": vertical, "cursor-ew-resize": !vertical },
                ]}
                data-handle={property}
                title={`Drag to set ${evenly(property).join(" and ")}. ${kind === "size" ? "" : `${ALONE} `}${FREELY}`}
                style={{
                  left: `${handle().x}px`,
                  top: `${handle().y}px`,
                  width: `${vertical ? handle().length : HIT}px`,
                  height: `${vertical ? HIT : handle().length}px`,
                  transform: "translate(-50%, -50%)",
                }}
                onPointerDown={(event) => pressHandle(event, handle())}
              >
                <div
                  class={[
                    "rounded-full",
                    {
                      "border border-accent": kind === "size",
                      // A space of nothing has no band, so its bar would lie on
                      // the text. It shows once the pointer is on it.
                      "opacity-0 group-hover:opacity-100": kind !== "size" && handle().value === 0,
                      "bg-orange-500": kind === "margin",
                      "bg-green-600": kind === "padding",
                      "bg-fuchsia-600": kind === "gap",
                      "bg-white": kind === "size",
                    },
                  ]}
                  style={{
                    width: vertical ? "100%" : `${thickness}px`,
                    height: vertical ? `${thickness}px` : "100%",
                  }}
                />
                <Show when={held()}>
                  <span
                    class={[
                      "absolute rounded bg-accent px-1 font-mono text-tag whitespace-nowrap text-on-accent",
                      {
                        "right-full mr-1": kind === "size",
                        "left-full ml-1": kind !== "size",
                      },
                    ]}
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
