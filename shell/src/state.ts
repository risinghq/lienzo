import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";

export type Frame = { id: string; path: string; width: number; height: number };

// One source element can render many nodes; `index` picks one of them.
export type Target = { frame: string; at: string; index: number };

export type View = { x: number; y: number; zoom: number };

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
export const [view, setView] = createSignal<View>({ x: 40, y: 40, zoom: 0.5 });
export const [selected, setSelected] = createSignal<Target>();
export const [hovered, setHovered] = createSignal<Target>();
// Counts edits, so a reader of source knows to read again.
export const [revision, setRevision] = createSignal(0);
export const [notice, setNotice] = createSignal<string>();

export const documents = new Map<string, HTMLIFrameElement>();

function persist() {
  localStorage.setItem(KEY, JSON.stringify(frames));
}

export function addFrame(path: string, width: number) {
  const height = width < 600 ? 844 : 800;
  setFrames(frames.length, { id: crypto.randomUUID(), path, width, height });
  persist();
}

export function removeFrame(id: string) {
  if (selected()?.frame === id) setSelected(undefined);
  setFrames((list) => list.filter((frame) => frame.id !== id));
  persist();
}

export function zoomAt(clientX: number, clientY: number, factor: number) {
  setView((now) => {
    const zoom = Math.min(4, Math.max(0.05, now.zoom * factor));
    const ratio = zoom / now.zoom;
    return {
      zoom,
      x: clientX - (clientX - now.x) * ratio,
      y: clientY - (clientY - now.y) * ratio,
    };
  });
}

export function pan(dx: number, dy: number) {
  setView((now) => ({ ...now, x: now.x + dx, y: now.y + dy }));
}

// The node a target names, or nothing while its frame reloads.
export function nodeOf(target: Target): Element | undefined {
  const page = documents.get(target.frame)?.contentDocument;
  return page?.querySelectorAll(`[data-lz="${CSS.escape(target.at)}"]`)[target.index];
}

export function countOf(target: Target): number {
  const page = documents.get(target.frame)?.contentDocument;
  return page?.querySelectorAll(`[data-lz="${CSS.escape(target.at)}"]`).length ?? 0;
}
