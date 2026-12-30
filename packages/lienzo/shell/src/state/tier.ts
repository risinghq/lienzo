import { createEffect, createMemo, createRoot, createSignal } from "solid-js";
import { view } from "./view.ts";

// Below it a page is too small to follow what moves in it.
export const STILL_BELOW_ZOOM = 0.25;

export const isStill = createRoot(() => createMemo(() => view().zoom < STILL_BELOW_ZOOM));

// A layer keeps the scale it was drawn at, so zooming in blurs it. Once the
// zoom rests, still pages leave their layers for a moment and are drawn again
// at the new scale.
const REST_MS = 150;
const [redrawing, setRedrawing] = createSignal(false);

export const isLayer = () => isStill() && !redrawing();

createRoot(() => {
  let drawnAt = STILL_BELOW_ZOOM;

  const stillZoom = () => (isStill() ? view().zoom : undefined);
  createEffect(stillZoom, (zoom) => {
    if (zoom === undefined) return void (drawnAt = STILL_BELOW_ZOOM);

    const rest = setTimeout(() => {
      const isBlurred = zoom > drawnAt;
      drawnAt = zoom;
      if (!isBlurred) return;

      setRedrawing(true);
      requestAnimationFrame(() => requestAnimationFrame(() => setRedrawing(false)));
    }, REST_MS);

    return () => clearTimeout(rest);
  });
});

export function tierOf() {
  const [near, setNear] = createSignal(true);

  const watch = (target: HTMLElement) => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), {
      rootMargin: "50%",
    });
    observer.observe(target);

    return () => observer.disconnect();
  };

  return { watch, isNear: near };
}
