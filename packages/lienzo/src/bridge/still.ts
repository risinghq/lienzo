// Holds a page still while the canvas draws it too small to follow, so the
// browser can move the picture it has instead of painting every page again.
//
// A held page still gets one animation frame a second. Without it, an entrance
// that zooming out interrupts would leave its element invisible.

const SETTLE_MS = 3000;
const STEP_MS = 1000;

const nativeRequest = globalThis.requestAnimationFrame.bind(globalThis);
const nativeCancel = globalThis.cancelAnimationFrame.bind(globalThis);

// The bridge's own frames, which are never held: the canvas waits for them.
export const nextFrame = nativeRequest;

let wanted = false;
let holding = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let loadedAt: number | undefined;

// Held callbacks have negative ids, which the browser never gives out.
let lastId = 0;
let held = new Map<number, FrameRequestCallback>();
let running = new Map<number, FrameRequestCallback>();

const animations = new Set<Animation>();
const videos = new Set<HTMLVideoElement>();

function request(callback: FrameRequestCallback): number {
  if (!holding) return nativeRequest(callback);

  held.set(--lastId, callback);

  return lastId;
}

function cancel(id: number) {
  if (id >= 0) return nativeCancel(id);

  held.delete(id);
  running.delete(id);
}

function runHeld() {
  if (held.size === 0) return;

  nativeRequest((now) => {
    running = held;
    held = new Map();

    for (const [id, callback] of running) {
      running.delete(id);
      try {
        callback(now);
      } catch (error) {
        reportError(error);
      }
    }
  });
}

const isEndless = (animation: Animation) =>
  animation.effect?.getComputedTiming().endTime === Infinity;

// What ends by itself is left to end.
function pauseEndless() {
  for (const animation of document.getAnimations()) {
    if (animation.playState !== "running" || !isEndless(animation)) continue;

    animation.pause();
    animations.add(animation);
  }

  for (const video of document.querySelectorAll("video")) {
    if (video.paused || !video.loop) continue;

    video.pause();
    videos.add(video);
  }
}

function step() {
  holding = true;
  pauseEndless();
  runHeld();
  timer = setTimeout(step, STEP_MS);
}

function release() {
  holding = false;
  runHeld();

  for (const animation of animations) {
    if (animation.playState === "paused") animation.play();
  }
  for (const video of videos) void video.play().catch(() => undefined);
  animations.clear();
  videos.clear();
}

function schedule() {
  clearTimeout(timer);
  if (!wanted || loadedAt === undefined) return;

  timer = setTimeout(step, Math.max(0, loadedAt + SETTLE_MS - performance.now()));
}

export function setStill(on: boolean) {
  if (on === wanted) return;

  wanted = on;
  schedule();
  if (!on) release();
}

// Libraries keep the function they find, so this runs before the page's own
// scripts.
export function wireStill() {
  globalThis.requestAnimationFrame = request;
  globalThis.cancelAnimationFrame = cancel;

  const loaded = () => {
    loadedAt = performance.now();
    schedule();
  };
  if (document.readyState === "complete") loaded();
  else addEventListener("load", loaded, { once: true });
}

// Paused by the canvas, and not by the person.
export const isStilled = (animation: Animation) => animations.has(animation);

// The person set the animation, so a page that moves again leaves it as it is.
export const keepAsSet = (animation: Animation) => animations.delete(animation);
