import { createStore } from "solid-js/store";
import type { ShownVersion } from "../../../src/protocol.ts";
import { selected, setSelected } from "./selection.ts";

// `of` is the frame this one was opened from, to compare a version with it.
export type Frame = {
  id: string;
  path: string;
  width: number;
  height: number;
  shows?: ShownVersion;
  of?: string;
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

export function addFrame(path: string, width: number) {
  const height = width < 600 ? 844 : 800;

  setFrames(frames.length, { id: crypto.randomUUID(), path, width, height });
  persist();
}

export const openedFrom = (origin: string) => frames.filter(({ of }) => of === origin);

// Adds a frame beside its origin, after the ones already opened from it, on the
// same page at the same size.
export function openBeside(origin: Frame, shows: ShownVersion) {
  const { id: of, path, width, height } = origin;
  const last = frames.findLastIndex((frame) => frame.id === of || frame.of === of);
  const opened: Frame = { id: crypto.randomUUID(), path, width, height, shows, of };

  setFrames((list) => list.toSpliced(last + 1, 0, opened));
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
