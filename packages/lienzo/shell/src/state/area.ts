import { batch, createSignal } from "solid-js";
import type { Rect } from "../../../src/bridge/protocol.ts";
import { ask } from "./bridge.ts";
import { setNotice } from "./notice.ts";
import { frameBeneath, pointWithin, rectBetween, type Pointer } from "./point.ts";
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
  if (to) setDrawn({ ...now, area: rectBetween(now.from, to) });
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
