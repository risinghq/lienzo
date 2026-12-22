import { BREAKPOINTS } from "../canvas/classes.ts";
import { detail } from "../canvas/doc.ts";
import { createFrame, type Point } from "../canvas/frame.ts";
import { createPilot } from "../canvas/pilot.ts";
import { createStore } from "../canvas/store.ts";
import { find } from "../find.ts";

const LEAST = 390;
const MOST = 1280;
const HEIGHT = 780;
const KEY_STEP = 32;

// A real frame drag settles on the width it is near, so 768 and 1280 are easy to hit.
const settle = (width: number) =>
  [LEAST, ...Object.values(BREAKPOINTS)].find((stop) => Math.abs(stop - width) < 10) ??
  Math.round(width);

export function mountWidth(root: HTMLElement): void {
  const stage = find(root, "[data-stage]");
  const grip = find(root, "[data-grip]");
  const parts = [...root.querySelectorAll<HTMLElement>("[data-from]")];
  const frame = createFrame(createStore(detail), () => {});
  stage.prepend(frame.root);

  let width = MOST;
  let scale = 1;

  const show = (next: number) => {
    width = Math.min(MOST, Math.max(LEAST, next));
    frame.resize(width, scale);
    grip.style.transform = `translateX(${width * scale}px)`;
    grip.setAttribute("aria-valuenow", String(width));
    const reached = parts.filter((part) => width >= Number(part.dataset.from));
    for (const part of parts) part.classList.toggle("is-active", part === reached.at(-1));
  };

  const layOut = () => {
    scale = (stage.clientWidth - grip.offsetWidth) / MOST;
    // A phone shows the frame larger and lets the drag cover what fits.
    if (scale < 0.4) scale = 0.4;
    frame.setHeight(HEIGHT);
    show(Math.min(width, (stage.clientWidth - grip.offsetWidth) / scale));
  };
  layOut();
  new ResizeObserver(layOut).observe(stage);
  const widest = () => Math.min(MOST, (stage.clientWidth - grip.offsetWidth) / scale);

  grip.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    grip.focus({ preventScroll: true });
    grip.setPointerCapture(event.pointerId);
    const start = event.clientX;
    const from = width;
    const move = (moved: PointerEvent) =>
      show(Math.min(widest(), settle(from + (moved.clientX - start) / scale)));
    const end = () => {
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("lostpointercapture", end);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("lostpointercapture", end);
  });
  grip.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[event.key];
    if (!step) return;
    event.preventDefault();
    show(Math.min(widest(), width + step));
  });

  createPilot(stage, async (hand) => {
    const at = (): Point => {
      const { x, y, width: across, height } = grip.getBoundingClientRect();
      return { x: x + across / 2, y: y + height / 2 };
    };
    await hand.glide(at);
    for (const next of [768, LEAST, widest()]) {
      const from = width;
      await hand.tween(0, 1, 1400, (part) => {
        const eased = part * part * (3 - 2 * part);
        show(Math.round(from + (next - from) * eased));
        hand.follow(at());
      });
      await hand.wait(700);
    }
  });
}
