import { createSignal } from "solid-js";

export type View = { x: number; y: number; zoom: number };

// Leaves room for what stands above a frame.
const MARGIN = 120;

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

// Below `least`, what does not fit runs off the right and the bottom.
function fitArea({ left, top, width, height }: Area, least = 0) {
  const room = stage.surface!.getBoundingClientRect();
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

  fitArea({ left: 0, top: 0, width: layer.offsetWidth, height: layer.offsetHeight });
}

export function fitFrames(ids: string[], least: number) {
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

  fitArea({ left, top, width: right - left, height: bottom - top }, least);
}
