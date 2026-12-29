import { For, Show, type JSX } from "solid-js";
import type { Insets } from "../../../src/bridge/protocol.ts";
import {
  cancelDrag,
  drag,
  dragTo,
  drop,
  letGo,
  snapValues,
  startDrag,
  type Values,
} from "../state/drag.ts";
import { selectAt } from "../state/pick.ts";
import { selected } from "../state/selection.ts";
import { onCanvasWheel } from "../state/view.ts";
import {
  draggedInset,
  draggedValue,
  HANDLES,
  isVertical,
  propertyOf,
  SIDES,
  type Handle,
  type Pull,
} from "./spacing.ts";

const HIT = 10;
const BAR = 3;
const SIZE_BAR = 5;
const SLACK = 3;
const REACH = 5;

type Dragging = {
  surface: HTMLElement;
  scale: number;
  values: Values;
  // The values after a move of `by` page pixels.
  after: (by: { x: number; y: number }, pull: (property: string) => Pull) => Values;
};

function press(event: PointerEvent, { surface, scale, values, after }: Dragging) {
  const target = selected();
  if (event.button !== 0 || !target) return;
  if (!startDrag({ target, values })) return;

  const listening = new AbortController();
  const { signal } = listening;
  let moving = false;

  const move = (moved: PointerEvent) => {
    const x = moved.clientX - event.clientX;
    const y = moved.clientY - event.clientY;
    moving ||= Math.hypot(x, y) >= SLACK;
    if (!moving) return;

    const freely = moved.ctrlKey || moved.metaKey;
    const pull = (property: string) =>
      freely
        ? { step: 1, snaps: [], reach: 0 }
        : { step: 4, snaps: snapValues(property), reach: REACH / scale };
    dragTo(after({ x: x / scale, y: y / scale }, pull));
  };
  const end = (finish: () => Promise<void>) => () => {
    listening.abort();
    void finish();
  };
  // A handle can lie over another element, and a click there means that one.
  const release = async () => {
    if (moving) return drop();

    letGo();
    await selectAt(target.frame, event);
  };

  // The surface holds the pointer: a handle goes away when its box gets small.
  surface.setPointerCapture(event.pointerId);
  surface.addEventListener("pointermove", move, { signal });
  surface.addEventListener("pointerup", end(release), { signal });
  surface.addEventListener("pointercancel", end(cancelDrag), { signal });
}

const FREELY = "Hold Ctrl or ⌘ for steps of 1 px and no snapping.";

// Beside the element and not over it: a click inside has to reach what it holds.
export function Grip(props: {
  insets: Insets;
  scale: number;
  surface: HTMLElement;
  children: JSX.Element;
}) {
  function pressGrip(event: PointerEvent) {
    const { insets, scale, surface } = props;
    const sides = SIDES.flatMap((side) => {
      const value = insets[side];
      return value === undefined ? [] : [{ side, value }];
    });

    press(event, {
      surface,
      scale,
      values: Object.fromEntries(sides.map(({ side, value }) => [side, value])),
      after: ({ x, y }, pull) =>
        Object.fromEntries(
          sides.map(({ side, value }) => [
            side,
            draggedInset(side, value, isVertical(side) ? y : x, pull(side)),
          ]),
        ),
    });
  }

  return (
    <span
      ref={(node) => node.addEventListener("wheel", onCanvasWheel, { passive: false })}
      class="pointer-events-auto flex cursor-move touch-none items-center gap-1"
      data-handle="position"
      title={`Drag to move. ${FREELY}`}
      onPointerDown={pressGrip}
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

    press(event, {
      surface: props.surface,
      scale: props.scale,
      values: { [property]: handle.value },
      after: ({ x, y }, pull) => ({
        [property]: draggedValue(handle, isVertical(handle.side) ? y : x, pull(property)),
      }),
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
                class="group pointer-events-auto absolute flex touch-none items-center justify-center"
                classList={{ "cursor-ns-resize": vertical, "cursor-ew-resize": !vertical }}
                data-handle={property}
                title={`Drag to set ${property}. ${FREELY}`}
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
                  class="rounded-full"
                  classList={{
                    "border border-accent": kind === "size",
                    // A space of nothing has no band, so its bar would lie on
                    // the text. It shows once the pointer is on it.
                    "opacity-0 group-hover:opacity-100": kind !== "size" && handle().value === 0,
                    "bg-orange-500": kind === "margin",
                    "bg-green-600": kind === "padding",
                    "bg-fuchsia-600": kind === "gap",
                    "bg-white": kind === "size",
                  }}
                  style={{
                    width: vertical ? "100%" : `${thickness}px`,
                    height: vertical ? `${thickness}px` : "100%",
                  }}
                />
                <Show when={held()}>
                  <span
                    class="absolute rounded bg-accent px-1 font-mono text-tag whitespace-nowrap text-on-accent"
                    classList={{
                      "right-full mr-1": kind === "size",
                      "left-full ml-1": kind !== "size",
                    }}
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
