import { documents } from "./frames.ts";

export type Pointer = Pick<MouseEvent, "clientX" | "clientY">;

// The frame whose page is under the pointer, and not a panel over it.
export function frameUnder({ clientX, clientY }: Pointer): string | undefined {
  const under = document.elementFromPoint(clientX, clientY);

  return [...documents].find(([, iframe]) => iframe === under)?.[0];
}

// The same, for a layer of the canvas that covers the frames.
export function frameBeneath({ clientX, clientY }: Pointer): string | undefined {
  const beneath = document.elementsFromPoint(clientX, clientY);

  return [...documents].find(([, iframe]) => beneath.includes(iframe))?.[0];
}

// The pointer in the page of a frame, in the page's own px.
export function pointIn(frame: string, { clientX, clientY }: Pointer) {
  const iframe = documents.get(frame);
  if (!iframe) return undefined;

  const outer = iframe.getBoundingClientRect();
  const scale = outer.width / iframe.offsetWidth;

  return { x: (clientX - outer.x) / scale, y: (clientY - outer.y) / scale };
}
