import type { Frame, Point, Spot } from "./frame.ts";

const STILL = "(prefers-reduced-motion: reduce)";

export type Hand = {
  wait(ms: number): Promise<void>;
  glide(to: () => Point, ms?: number): Promise<void>;
  // Keeps the cursor on something a tween moves.
  follow(point: Point): void;
  tap(element: Element): Promise<void>;
  pull(frame: Frame, spot: Spot, value: number, ms?: number): Promise<void>;
  tween(from: number, to: number, ms: number, step: (value: number) => void): Promise<void>;
  type(element: HTMLElement, text: string): Promise<void>;
};

export type Pilot = { readonly playing: boolean; play(): void; stop(): void };

const smooth = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export function centreOf(element: Element): Point {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2 };
}

class Stopped extends Error {}

export function createPilot(
  stage: HTMLElement,
  script: (hand: Hand) => Promise<void>,
  { loop = false, onChange = () => {} }: { loop?: boolean; onChange?: () => void } = {},
): Pilot {
  const cursor = document.createElement("div");
  cursor.className = "cursor";
  cursor.setAttribute("aria-hidden", "true");
  stage.append(cursor);

  let run = 0;
  let playing = false;
  let isSeen = false;
  let at: Point | undefined;
  const allowed = () => !matchMedia(STILL).matches;

  const show = ({ x, y }: Point) => {
    const origin = stage.getBoundingClientRect();
    at = { x: x - origin.left, y: y - origin.top };
    cursor.style.transform = `translate(${at.x}px, ${at.y}px)`;
  };

  // Time stands still while the stage is out of view, so a scene resumes where
  // the reader left it.
  const handFor = (own: number): Hand => {
    const tween: Hand["tween"] = (from, to, ms, step) =>
      new Promise((resolve, reject) => {
        let spent = 0;
        let before = performance.now();
        const tick = (now: number) => {
          if (own !== run) return reject(new Stopped());
          if (isSeen) spent += Math.min(now - before, 50);
          before = now;
          const part = ms === 0 ? 1 : Math.min(1, spent / ms);
          step(from + (to - from) * part);
          if (part < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });

    const glide: Hand["glide"] = async (to, ms = 700) => {
      const origin = stage.getBoundingClientRect();
      const start = at ?? { x: origin.width * 0.6, y: origin.height * 0.8 };
      cursor.classList.add("is-shown");
      await tween(0, 1, ms, (part) => {
        const now = stage.getBoundingClientRect();
        const end = to();
        const eased = smooth(part);
        const from = { x: start.x + now.left, y: start.y + now.top };
        show({ x: from.x + (end.x - from.x) * eased, y: from.y + (end.y - from.y) * eased });
      });
    };

    return {
      tween,
      glide,
      follow: show,
      wait: (ms) => tween(0, 1, ms, () => {}),
      async tap(element) {
        await glide(() => centreOf(element));
        cursor.classList.add("is-down");
        await tween(0, 1, 120, () => {});
        cursor.classList.remove("is-down");
        element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      },
      async pull(frame, spot, value, ms = 1100) {
        const handle = frame.handleAt(spot);
        if (!handle) return;
        await glide(() => frame.handleAt(spot) ?? handle);
        cursor.classList.add("is-down");
        const held = frame.grab(spot);
        try {
          await tween(0, 1, ms, (part) => {
            held.to(held.value + (value - held.value) * smooth(part));
            show(frame.handleAt(spot) ?? handle);
          });
          held.release();
        } catch (error) {
          held.cancel();
          throw error;
        } finally {
          cursor.classList.remove("is-down");
        }
      },
      async type(element, text) {
        await tween(0, text.length, text.length * 22, (length) => {
          element.textContent = text.slice(0, Math.round(length));
        });
      },
    };
  };

  const start = async () => {
    const own = ++run;
    playing = true;
    onChange();
    const hand = handFor(own);
    try {
      do await script(hand);
      while (loop);
      pilot.stop();
    } catch (error) {
      if (!(error instanceof Stopped)) throw error;
    }
  };

  const pilot: Pilot = {
    get playing() {
      return playing;
    },
    play() {
      if (!playing) void start();
    },
    stop() {
      run += 1;
      playing = false;
      cursor.classList.remove("is-shown", "is-down");
      onChange();
    },
  };

  let hasStarted = false;
  new IntersectionObserver(
    ([entry]) => {
      isSeen = entry!.isIntersecting;
      if (!isSeen || hasStarted || !allowed()) return;
      hasStarted = true;
      pilot.play();
    },
    { threshold: 0.35 },
  ).observe(stage);

  // The reader's own hand takes over from the scripted one for good.
  for (const type of ["pointerdown", "keydown"]) {
    stage.addEventListener(
      type,
      (event) => {
        if (!event.isTrusted || (event.target as Element).closest("[data-pilot]")) return;
        hasStarted = true;
        if (playing) pilot.stop();
      },
      { capture: true },
    );
  }

  return pilot;
}
