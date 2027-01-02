import { createSignal } from "solid-js";

// Lines at a place on each axis: across the page of a frame, in its px, or
// across the whole canvas.
export type Guides = { x: number[]; y: number[] };

const KEY = "lienzo.guides";
const NONE: Guides = { x: [], y: [] };

const isNumbers = (value: unknown) => Array.isArray(value) && value.every(Number.isFinite);

function saved(): Guides {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as Guides | null;

    return value && isNumbers(value.x) && isNumbers(value.y) ? value : NONE;
  } catch {
    return NONE;
  }
}

// The guides that belong to no frame.
export const [canvasGuides, setCanvasGuides] = createSignal<Guides>(saved());

export const persistGuides = () => localStorage.setItem(KEY, JSON.stringify(canvasGuides()));
