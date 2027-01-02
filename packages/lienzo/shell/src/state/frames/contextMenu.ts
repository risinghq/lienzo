import { createSignal } from "solid-js";
import type { Named } from "../../../../src/bridge/protocol.ts";
import { ask } from "./bridge.ts";
import { pointIn, type Pointer } from "./point.ts";
import { recording } from "./recorder.ts";
import {
  isSame,
  selectFrames,
  selection,
  selectedFrames,
  setSelected,
  type Target,
} from "./selection.ts";

// The menu of the right button, where the pointer was. `on` says whose actions
// it lists, and `under` the elements the page has there, the topmost first.
export type Opened = {
  x: number;
  y: number;
  on: "element" | "canvas" | "frame";
  under: { target: Target; tag: string; text: string }[];
};

const [contextMenu, setContextMenu] = createSignal<Opened>();
export { contextMenu };

export const closeContextMenu = () => setContextMenu(undefined);

export function openForCanvas({ clientX, clientY }: Pointer) {
  setContextMenu({ x: clientX, y: clientY, on: "canvas", under: [] });
}

// The actions act on the selected frames. A frame outside them becomes the
// selection, as a press on its name would make it.
export function openForFrame(id: string, { clientX, clientY }: Pointer) {
  if (!selectedFrames().includes(id)) selectFrames([id]);

  setContextMenu({ x: clientX, y: clientY, on: "frame", under: [] });
}

// The actions act on the selection. An element outside it becomes the selection.
export function openForElement(target: Target, pointer: Pointer, under: Opened["under"] = []) {
  if (!selection().some((one) => isSame(one, target))) setSelected(target);

  setContextMenu({ x: pointer.clientX, y: pointer.clientY, on: "element", under });
}

async function elementsAt(frame: string, pointer: Pointer): Promise<Opened["under"]> {
  const point = pointIn(frame, pointer);
  const stack: Named[] = point ? await ask(frame, "stack", point).catch(() => []) : [];

  return stack.map(({ ref, ...named }) => ({ target: { frame, ...ref }, ...named }));
}

export async function openInPage(frame: string, pointer: Pointer) {
  if (recording() === frame) return;

  const under = await elementsAt(frame, pointer);
  const [top] = under;

  if (top) openForElement(top.target, pointer, under);
  else openForCanvas(pointer);
}

// A label belongs to its element, and what it covers is still in the list.
export async function openOnLabel(target: Target, pointer: Pointer) {
  openForElement(target, pointer, await elementsAt(target.frame, pointer));
}
