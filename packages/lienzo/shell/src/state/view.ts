import { createSignal } from "solid-js";

// Where the canvas sits in the window, and how large it is drawn.
export type View = { x: number; y: number; zoom: number };

const MARGIN = 96;

export const [view, setView] = createSignal<View>({ x: 40, y: 40, zoom: 0.5 });

// The canvas sets these when it mounts. `fit` measures them.
export const stage: { surface?: HTMLElement; layer?: HTMLElement } = {};

// A mouse sends many moves per frame; one update per animation frame is enough.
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

// Zooms so the point under the cursor stays under it.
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

// Centres every frame in the surface, never larger than life.
export function fit() {
  const { surface, layer } = stage;
  if (!surface || !layer) return;

  const room = surface.getBoundingClientRect();
  const across = (room.width - MARGIN) / layer.offsetWidth;
  const down = (room.height - MARGIN) / layer.offsetHeight;
  const zoom = Math.min(1, across, down);

  setView({
    zoom,
    x: room.left + (room.width - layer.offsetWidth * zoom) / 2,
    y: room.top + (room.height - layer.offsetHeight * zoom) / 2,
  });
}
