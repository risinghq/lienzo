import { createEffect, createMemo, createRoot, createSignal } from "solid-js";
import { awaited } from "../lib/awaited.ts";
import type { FrameBox } from "../frames/frame-layout.ts";
import { frames } from "../frames/frames.ts";
import { hiddenIn } from "../lib/hidden.ts";
import { layerFrame } from "../frames/layers.ts";
import { recording } from "../frames/recorder.ts";
import { selection } from "../frames/selection.ts";
import { source } from "../link/source.ts";
import { STILL_BELOW_ZOOM } from "../frames/tier.ts";
import { writingIn } from "../source/typing.ts";
import { view, type View } from "../frames/view.ts";

// How many frames run their page. Each one costs the memory and the work of a
// browser tab, so the others show a picture of it.
const MOST_LIVE = 8;

// How long the view holds still before the pages in it start, so that none
// loads for a frame that only passes by.
const REST_MS = 300;

const [rested, setRested] = createSignal<View>();

createRoot(() =>
  createEffect(view, (now) => {
    const rest = setTimeout(() => setRested(now), REST_MS);

    return () => clearTimeout(rest);
  }),
);

// How far a frame is from the middle of a view, in the px of the canvas.
export function farFromMiddle(box: FrameBox): number {
  const { x, y, zoom } = rested() ?? view();
  const across = box.x + box.width / 2 - (window.innerWidth / 2 - x) / zoom;
  const down = box.y + box.height / 2 - (window.innerHeight / 2 - y) / zoom;

  return Math.hypot(across, down);
}

// Whether a view shows some of a frame, or would after a move of `beyond`
// windows to any side.
function isInside(box: FrameBox, { x, y, zoom }: View, beyond = 0): boolean {
  const left = x + box.x * zoom;
  const top = y + box.y * zoom;
  const across = window.innerWidth * beyond;
  const down = window.innerHeight * beyond;

  return (
    left < window.innerWidth + across &&
    top < window.innerHeight + down &&
    left + box.width * zoom > -across &&
    top + box.height * zoom > -down
  );
}

// Whether a frame is in view or a short move away from it.
export const isNear = (box: FrameBox) => isInside(box, rested() ?? view(), 0.5);

// The frames that can be worked on where they are, the nearest first.
function inReach(): string[] {
  const now = rested();
  if (!now || now.zoom < STILL_BELOW_ZOOM) return [];

  return frames
    .filter((frame) => isInside(frame, now))
    .toSorted((one, other) => farFromMiddle(one) - farFromMiddle(other))
    .map(({ id }) => id);
}

// The frames whose page holds something that a picture of it would lose.
function inUse(): string[] {
  const held = [
    ...selection().map(({ frame }) => frame),
    layerFrame(),
    recording(),
    writingIn(),
    ...awaited(),
    ...frames.map(({ id }) => id).filter((id) => hiddenIn(id).length > 0),
  ];

  return frames.map(({ id }) => id).filter((id) => held.includes(id));
}

// Set when nothing can draw pictures. Every frame then runs its page.
export const [isRefused, setIsRefused] = createSignal(false);

// Whether the canvas has more frames than run at once.
export const hasSleepers = () => source === "live" && !isRefused() && frames.length > MOST_LIVE;

// The ones that run stay ahead of others in reach, so a small move of the view
// stops none of them.
function choose(before: string[] = []): string[] {
  const all = frames.map(({ id }) => id);
  if (!hasSleepers()) return all;

  const used = inUse();
  const reached = inReach();
  const running = before.filter((id) => all.includes(id));
  const kept = running.filter((id) => reached.includes(id));
  const ranked = [...new Set([...used, ...kept, ...reached, ...running])];

  return ranked.slice(0, Math.max(MOST_LIVE, used.length));
}

const live = createRoot(() => createMemo(choose));

export const isLive = (frame: string) => live().includes(frame);
