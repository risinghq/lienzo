import { batch, createSignal } from "solid-js";
import type { Rect } from "../../../src/bridge/protocol.ts";
import { ask } from "./bridge.ts";
import { documents } from "./frames.ts";
import { setNotice } from "./notice.ts";
import { frameBeneath, pointIn, type Pointer } from "./point.ts";
import { recording } from "./recorder.ts";
import { setArea, setSelected } from "./selection.ts";

// A smaller box, in the page's px, is a click and not an area.
const LEAST = 8;

// Whether a press on a page starts an area instead of selecting what is there.
export const [isDrawing, setIsDrawing] = createSignal(false);

type Drawn = { frame: string; from: { x: number; y: number }; area: Rect };

// The box under the pointer, until the page has said what holds it.
const [drawn, setDrawn] = createSignal<Drawn>();
export { drawn };

export function stopDrawing() {
  setDrawn(undefined);
  setIsDrawing(false);
}

// The pointer in a frame's page, or at the page's nearest edge.
function pointWithin(frame: string, pointer: Pointer) {
  const point = pointIn(frame, pointer);
  const { offsetWidth, offsetHeight } = documents.get(frame) ?? {};
  if (!point || !offsetWidth || !offsetHeight) return undefined;

  return {
    x: Math.min(offsetWidth, Math.max(0, point.x)),
    y: Math.min(offsetHeight, Math.max(0, point.y)),
  };
}

export function startArea(pointer: Pointer): boolean {
  const frame = frameBeneath(pointer);
  const from = frame !== undefined && frame !== recording() && pointWithin(frame, pointer);
  if (!from) return false;

  setDrawn({ frame: frame!, from, area: { ...from, width: 0, height: 0 } });
  return true;
}

export function stretchArea(pointer: Pointer) {
  const now = drawn();
  const to = now && pointWithin(now.frame, pointer);
  if (!to) return;

  const { from } = now;
  const area = {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  };
  setDrawn({ ...now, area });
}

// Selects the element that holds the area, and asks what should change in it.
export async function endArea() {
  const now = drawn();
  if (!now) return;
  if (now.area.width < LEAST || now.area.height < LEAST) return void setDrawn(undefined);

  setIsDrawing(false);
  const held = await ask(now.frame, "holder", now.area).catch(() => null);
  // Another area can have been started since.
  if (drawn() !== now) return;

  setDrawn(undefined);
  if (!held || held.ref.at === "") {
    return setNotice("Nothing there comes from the project's source, so no note can point at it.");
  }

  const target = { frame: now.frame, ...held.ref };
  batch(() => {
    setSelected(target);
    setArea({ target, box: held.area, isAsked: true });
  });
}
