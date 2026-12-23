import { ask } from "./bridge.ts";
import { pointIn, type Pointer } from "./point.ts";
import { select, setHovered, type Target } from "./selection.ts";

type Click = Pick<MouseEvent, "clientX" | "clientY" | "shiftKey">;

// What the page has under the pointer, where a handle or a label covers it.
async function targetUnder(frame: string, pointer: Pointer): Promise<Target | undefined> {
  const point = pointIn(frame, pointer);
  const ref = point && (await ask(frame, "nodeAt", point).catch(() => null));

  return ref ? { frame, ...ref } : undefined;
}

export async function selectAt(frame: string, click: Click) {
  select(await targetUnder(frame, click), click.shiftKey);
}

let pointed: Pointer | undefined;

export async function hoverAt(frame: string, pointer: Pointer) {
  pointed = pointer;
  const target = await targetUnder(frame, pointer);

  if (pointed === pointer) setHovered(target);
}

export function stopHover() {
  pointed = undefined;
  setHovered(undefined);
}
