import { documents } from "./frames.ts";

export type Pointer = Pick<MouseEvent, "clientX" | "clientY">;

// The pointer in the page of a frame, in the page's own px.
export function pointIn(frame: string, { clientX, clientY }: Pointer) {
  const iframe = documents.get(frame);
  if (!iframe) return undefined;

  const outer = iframe.getBoundingClientRect();
  const scale = outer.width / iframe.offsetWidth;

  return { x: (clientX - outer.x) / scale, y: (clientY - outer.y) / scale };
}
