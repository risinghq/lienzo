import { createSignal, flush } from "solid-js";
import type { Guide } from "../../../src/bridge/protocol.ts";
import { canvasGuides } from "./canvas-guides.ts";
import { finishFrameChange, frameSnapshot, frames, moveFrames, restoreFrames } from "./frames.ts";
import type { FrameBox } from "./frame-layout.ts";
import { snapFrames } from "./frame-snap.ts";
import { hasRulers } from "./rulers.ts";
import { selectFrame, selectedFrames, selectFrames } from "./selection.ts";
import { view } from "./view.ts";

export const [frameGuides, setFrameGuides] = createSignal<Guide[]>([]);
export const [marquee, setMarquee] = createSignal<FrameBox>();
export const [isFrameDragging, setIsFrameDragging] = createSignal(false);
let cancel: (() => void) | undefined;

export function cancelFrameDrag() {
  cancel?.();
}

export function capture(
  event: PointerEvent,
  move: (event: PointerEvent) => void,
  finish: (cancelled: boolean) => void,
) {
  const handle = event.currentTarget as HTMLElement;
  const stop = (cancelled: boolean) => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("lostpointercapture", release);
    handle.removeEventListener("pointercancel", abort);
    window.removeEventListener("blur", abort);
    cancel = undefined;
    setIsFrameDragging(false);
    setFrameGuides([]);
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    finish(cancelled);
  };
  const release = () => stop(false);
  const abort = () => stop(true);

  cancel = abort;
  setIsFrameDragging(true);
  handle.setPointerCapture(event.pointerId);
  handle.addEventListener("pointermove", move);
  handle.addEventListener("lostpointercapture", release);
  handle.addEventListener("pointercancel", abort);
  window.addEventListener("blur", abort);
}

export function frameGesture(
  event: PointerEvent,
  move: (event: PointerEvent) => void,
  end?: (cancelled: boolean) => void,
) {
  const before = frameSnapshot();
  capture(event, move, (cancelled) => {
    if (cancelled) restoreFrames(before);
    else finishFrameChange(before);
    end?.(cancelled);
  });
}

export function dragFrame(event: PointerEvent & { currentTarget: HTMLButtonElement }, id: string) {
  if (event.button !== 0) return;
  event.preventDefault();

  // Shift held on an already selected name would toggle it off on press, so
  // holding Shift first could never drag on one axis. The name leaves the
  // selection on release instead, only when the press did not move it.
  const dropsOnRelease = event.shiftKey && selectedFrames().includes(id);
  // What is typed in a field belongs to the frames selected until now.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (!dropsOnRelease && (event.shiftKey || !selectedFrames().includes(id))) {
    selectFrame(id, event.shiftKey);
    flush();
  }
  if (!selectedFrames().includes(id)) return;

  const chosen = frames
    .filter(({ id }) => selectedFrames().includes(id))
    .map((frame) => ({ ...frame }));
  const others = frames
    .filter(({ id }) => !selectedFrames().includes(id))
    .map((frame) => ({ ...frame }));
  const from = { x: event.clientX, y: event.clientY };
  const zoom = view().zoom;
  let moved = false;
  frameGesture(
    event,
    (event) => {
      let dx = (event.clientX - from.x) / zoom;
      let dy = (event.clientY - from.y) / zoom;
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 4) moved = true;

      const axis = event.shiftKey ? (Math.abs(dx) >= Math.abs(dy) ? "x" : "y") : undefined;
      if (axis === "x") dy = 0;
      if (axis === "y") dx = 0;

      const placed = chosen.map((frame) => ({ ...frame, x: frame.x + dx, y: frame.y + dy }));
      const snap =
        event.ctrlKey || event.metaKey
          ? { x: 0, y: 0, guides: [] }
          : snapFrames(placed, others, hasRulers() ? canvasGuides() : undefined, 6 / zoom, axis);

      setFrameGuides(snap.guides);
      moveFrames(
        placed.map(({ id, x, y }) => ({
          id,
          x: Math.round(x + snap.x),
          y: Math.round(y + snap.y),
        })),
      );
    },
    (cancelled) => {
      if (!cancelled && dropsOnRelease && !moved) {
        selectFrames(selectedFrames().filter((one) => one !== id));
      }
    },
  );
}

export function marqueeFrames(event: PointerEvent) {
  const before = selectedFrames();
  const transform = view();
  const from = {
    x: (event.clientX - transform.x) / transform.zoom,
    y: (event.clientY - transform.y) / transform.zoom,
  };
  if (!event.shiftKey) selectFrames([]);

  capture(
    event,
    (moved) => {
      const x = (moved.clientX - transform.x) / transform.zoom;
      const y = (moved.clientY - transform.y) / transform.zoom;
      const box = {
        x: Math.min(from.x, x),
        y: Math.min(from.y, y),
        width: Math.abs(x - from.x),
        height: Math.abs(y - from.y),
      };
      setMarquee(box);
      const inside = frames
        .filter(
          (frame) =>
            frame.x >= box.x &&
            frame.y >= box.y &&
            frame.x + frame.width <= box.x + box.width &&
            frame.y + frame.height <= box.y + box.height,
        )
        .map(({ id }) => id);
      selectFrames(
        event.shiftKey
          ? [
              ...before.filter((id) => !inside.includes(id)),
              ...inside.filter((id) => !before.includes(id)),
            ]
          : inside,
      );
    },
    (cancelled) => {
      setMarquee(undefined);
      if (cancelled) selectFrames(before);
    },
  );
}
