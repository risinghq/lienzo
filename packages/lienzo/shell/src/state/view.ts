import { createSignal } from "solid-js";
import { isOpen, NARROW } from "./panel.ts";

export type View = { x: number; y: number; zoom: number };

// Leaves room for what stands above a frame.
const MARGIN = 80;

// What the cards over the canvas cover. The inspector has its room before it
// shows, so that a click on an element does not put the element under it.
const SIDE = 268;
const INSPECTOR = 300;
const TOOLS = 48;

// A smaller page cannot be read. What does not fit is a pan away.
const LEAST_ZOOM = 0.45;

export const [view, setView] = createSignal<View>({ x: 40, y: 40, zoom: 0.5 });

export const stage: { surface?: HTMLElement; layer?: HTMLElement } = {};

let owed = { dx: 0, dy: 0 };
let flushing = false;

export function pan(dx: number, dy: number) {
  owed = { dx: owed.dx + dx, dy: owed.dy + dy };
  if (flushing) return;

  flushing = true;
  requestAnimationFrame(() => {
    const { dx, dy } = owed;
    owed = { dx: 0, dy: 0 };
    flushing = false;
    setView((now) => ({ ...now, x: now.x + dx, y: now.y + dy }));
  });
}

export function zoomAt(clientX: number, clientY: number, factor: number) {
  setView((now) => {
    const zoom = Math.min(4, Math.max(0.05, now.zoom * factor));
    const ratio = zoom / now.zoom;

    return {
      zoom,
      x: clientX - (clientX - now.x) * ratio,
      y: clientY - (clientY - now.y) * ratio,
    };
  });
}

export function zoomByWheel(clientX: number, clientY: number, deltaY: number) {
  zoomAt(clientX, clientY, Math.exp(-deltaY / 200));
}

export function onCanvasWheel(event: WheelEvent) {
  event.preventDefault();

  if (event.ctrlKey || event.metaKey) zoomByWheel(event.clientX, event.clientY, event.deltaY);
  else pan(-event.deltaX, -event.deltaY);
}

type Area = { left: number; top: number; width: number; height: number };

// The part of the canvas that no card covers.
function openRoom(): Area {
  const { left, top, width, height } = stage.surface!.getBoundingClientRect();
  const isNarrow = width < NARROW;
  const side = isOpen() && !isNarrow ? SIDE : 0;
  const inspector = isNarrow ? 0 : INSPECTOR;

  return { left: left + side, top, width: width - side - inspector, height: height - TOOLS };
}

// Below `least`, what does not fit runs off the right and the bottom.
function fitArea({ left, top, width, height }: Area, least: number, room = openRoom()) {
  const across = (room.width - MARGIN) / width;
  const down = (room.height - MARGIN) / height;
  const zoom = Math.max(least, Math.min(1, across, down));
  const before = (space: number, size: number) => Math.max(MARGIN / 2, (space - size * zoom) / 2);

  setView({
    zoom,
    x: room.left + before(room.width, width) - left * zoom,
    y: room.top + before(room.height, height) - top * zoom,
  });
}

export function fit() {
  const { surface, layer } = stage;
  if (!surface || !layer) return;

  const { offsetWidth: width, offsetHeight: height } = layer;
  fitArea({ left: 0, top: 0, width, height }, LEAST_ZOOM);
}

export function fitFrames(ids: string[], least: number, room?: Area) {
  const { surface, layer } = stage;
  if (!surface || !layer) return;

  const drawn = [...layer.querySelectorAll<HTMLElement>("[data-frame]")].filter(({ dataset }) =>
    ids.includes(dataset.frame!),
  );
  if (drawn.length === 0) return;

  const left = Math.min(...drawn.map((frame) => frame.offsetLeft));
  const top = Math.min(...drawn.map((frame) => frame.offsetTop));
  const right = Math.max(...drawn.map((frame) => frame.offsetLeft + frame.offsetWidth));
  const bottom = Math.max(...drawn.map((frame) => frame.offsetTop + frame.offsetHeight));

  fitArea({ left, top, width: right - left, height: bottom - top }, least, room);
}
