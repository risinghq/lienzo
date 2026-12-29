// Puts a live lienzo in each `data-playground` of the page, named by its scene.
import type { Playground } from "../playground/api.ts";

export type { Line, Playground, Ran } from "../playground/api.ts";

// The canvas needs a screen this wide for its panels. A smaller one shows the
// pages alone.
const CANVAS_FITS = 900;

// Starts one before it is scrolled to.
const AHEAD = "500px";

export const showsCanvas = () => innerWidth >= CANVAS_FITS;

function addressIn(host: HTMLElement) {
  const { playground: scene, pagesOnly } = host.dataset;
  const isSmall = pagesOnly !== undefined || !showsCanvas();

  return `/playground/${isSmall ? "stage" : ""}?scene=${scene}`;
}

function open(host: HTMLElement): Promise<Playground> {
  const frame = document.createElement("iframe");
  const ready = new Promise<Playground>((resolve) =>
    frame.addEventListener(
      "playground",
      (event) => resolve((event as CustomEvent<Playground>).detail),
      { once: true },
    ),
  );

  frame.title = host.dataset.title!;
  frame.src = addressIn(host);
  host.append(frame);

  return ready;
}

const near = (host: HTMLElement) =>
  new Promise<void>((resolve) => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry!.isIntersecting) return;

        observer.disconnect();
        resolve();
      },
      { rootMargin: AHEAD },
    );

    observer.observe(host);
  });

export async function playgroundOf(scene: string): Promise<Playground> {
  const host = document.querySelector<HTMLElement>(`[data-playground="${scene}"]`)!;
  await near(host);

  return open(host);
}
