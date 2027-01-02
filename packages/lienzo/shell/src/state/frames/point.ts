import type { Rect } from "../../../../src/bridge/protocol.ts";
import { surfaces } from "./frames.ts";

export type Pointer = Pick<MouseEvent, "clientX" | "clientY">;

// The frame whose page is under the pointer, and not a panel over it.
export function frameUnder({ clientX, clientY }: Pointer): string | undefined {
  const under = document.elementFromPoint(clientX, clientY);

  return [...surfaces].find(([, surface]) => surface.contains(under))?.[0];
}

// The same, for a layer of the canvas that covers the frames.
export function frameBeneath({ clientX, clientY }: Pointer): string | undefined {
  const beneath = document.elementsFromPoint(clientX, clientY);

  return [...surfaces].find(([, surface]) => beneath.includes(surface))?.[0];
}

// The pointer in the page of a frame, in the page's own px.
export function pointIn(frame: string, { clientX, clientY }: Pointer) {
  const surface = surfaces.get(frame);
  if (!surface) return undefined;

  const outer = surface.getBoundingClientRect();
  const scale = scaleOf(frame);

  return { x: (clientX - outer.x) / scale, y: (clientY - outer.y) / scale };
}

// How large the canvas draws a page.
export function scaleOf(frame: string): number {
  const surface = surfaces.get(frame);

  return surface ? surface.getBoundingClientRect().width / surface.offsetWidth : 1;
}

type Point = { x: number; y: number };

// Where the canvas shows a point of a page, which is what `pointIn` takes.
export function pointerAt(frame: string, { x, y }: Point): Pointer {
  const outer = surfaces.get(frame)?.getBoundingClientRect();
  const scale = scaleOf(frame);

  return { clientX: (outer?.x ?? 0) + x * scale, clientY: (outer?.y ?? 0) + y * scale };
}

// The pointer in a frame's page, or at the page's nearest edge.
export function pointWithin(frame: string, pointer: Pointer): Point | undefined {
  const point = pointIn(frame, pointer);
  const { offsetWidth, offsetHeight } = surfaces.get(frame) ?? {};
  if (!point || !offsetWidth || !offsetHeight) return undefined;

  return {
    x: Math.min(offsetWidth, Math.max(0, point.x)),
    y: Math.min(offsetHeight, Math.max(0, point.y)),
  };
}

export function rectBetween(from: Point, to: Point): Rect {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  };
}
