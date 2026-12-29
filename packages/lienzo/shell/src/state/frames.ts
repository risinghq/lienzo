import { createStore } from "solid-js/store";
import type { ShownVersion } from "../../../src/protocol.ts";
import { selected, setSelected } from "./selection.ts";

// `of` is the frame this one was opened from, to compare a version with it.
// `theme` names the theme it shows; without it the page follows the system.
export type Frame = {
  id: string;
  path: string;
  width: number;
  height: number;
  shows?: ShownVersion;
  of?: string;
  theme?: string;
};

const KEY = "lienzo.frames";

const starting: Frame[] = [
  { id: "a", path: "/", width: 390, height: 844 },
  { id: "b", path: "/", width: 1280, height: 800 },
];

function saved(): Frame[] {
  try {
    const frames = JSON.parse(localStorage.getItem(KEY) ?? "null") as Frame[] | null;

    return frames?.length ? frames : starting;
  } catch {
    return starting;
  }
}

export const [frames, setFrames] = createStore<Frame[]>(saved());

export const documents = new Map<string, HTMLIFrameElement>();

function persist() {
  localStorage.setItem(KEY, JSON.stringify(frames));
}

export function addFrame(path: string, width: number): string {
  const id = crypto.randomUUID();
  const height = width < 600 ? 844 : 800;

  setFrames(frames.length, { id, path, width, height });
  persist();

  return id;
}

export const openedFrom = (origin: string) => frames.filter(({ of }) => of === origin);

// Adds a frame beside its origin, after the ones already opened from it, on the
// same page at the same size.
export function openBeside(origin: Frame, shows: ShownVersion) {
  const { id: of, path, width, height, theme } = origin;
  insertAfter(of, { id: crypto.randomUUID(), path, width, height, theme, shows, of });
}

// Adds a frame on the same page in another theme, after the origin's versions.
export function openInTheme(origin: Frame, theme: string): string {
  const { path, width, height } = origin;
  const id = crypto.randomUUID();
  insertAfter(origin.of ?? origin.id, { id, path, width, height, theme });

  return id;
}

function insertAfter(origin: string, opened: Frame) {
  const last = frames.findLastIndex((frame) => frame.id === origin || frame.of === origin);

  setFrames((list) => list.toSpliced(last + 1, 0, opened));
  persist();
}

// Smaller than any phone, and larger than any screen.
const SMALLEST = 120;
const LARGEST = 8_000;

const sized = (length: number) => Math.round(Math.min(LARGEST, Math.max(SMALLEST, length)));

// Frames opened to compare versions keep the size of the one they came from.
// A drag calls it on each move, and the browser remembers only the last size.
export function resize(frame: Frame, size: { width?: number; height?: number }, done = true) {
  const origin = frame.of ?? frame.id;
  const { width = frame.width, height = frame.height } = size;

  setFrames(({ id, of }) => id === origin || of === origin, {
    width: sized(width),
    height: sized(height),
  });
  if (done) persist();
}

export function setTheme(id: string, theme: string | undefined) {
  setFrames((frame) => frame.id === id, "theme", theme);
  persist();
}

export function setShows(id: string, shows: ShownVersion | undefined) {
  setFrames((frame) => frame.id === id, "shows", shows);
  persist();
}

export function removeFrames(ids: string[]) {
  const target = selected();
  if (target && ids.includes(target.frame)) setSelected(undefined);

  setFrames((list) => list.filter((frame) => !ids.includes(frame.id)));
  persist();
}
