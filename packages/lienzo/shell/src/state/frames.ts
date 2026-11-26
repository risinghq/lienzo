import { createStore } from "solid-js/store";

// A page of the project, drawn at one device size.
export type Frame = { id: string; path: string; width: number; height: number };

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

// The iframe of each frame on the canvas, by frame id.
export const documents = new Map<string, HTMLIFrameElement>();

function persist() {
  localStorage.setItem(KEY, JSON.stringify(frames));
}

export function addFrame(path: string, width: number) {
  // The height is fixed: a frame as tall as its page would grow without end
  // on a page sized in viewport units.
  const height = width < 600 ? 844 : 800;

  setFrames(frames.length, { id: crypto.randomUUID(), path, width, height });
  persist();
}

export function removeFrame(id: string) {
  setFrames((list) => list.filter((frame) => frame.id !== id));
  persist();
}
