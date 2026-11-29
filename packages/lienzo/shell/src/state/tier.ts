import { createMemo, createSignal } from "solid-js";
import { stage, view } from "./view.ts";

export const PARK_BELOW_ZOOM = 0.25;

export function tierOf() {
  const [near, setNear] = createSignal(true);

  const watch = (target: HTMLElement) => {
    const observer = new IntersectionObserver(
      ([entry]) => setNear(entry!.isIntersecting),
      {
        root: stage.surface ?? null,
        rootMargin: "50%",
      },
    );
    observer.observe(target);

    return () => observer.disconnect();
  };

  const parked = createMemo(() => !near() || view().zoom < PARK_BELOW_ZOOM);

  return { watch, parked };
}
