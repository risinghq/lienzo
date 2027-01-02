import { createSignal } from "solid-js";
import type { Rect } from "../../../../src/bridge/protocol.ts";
import { ask } from "../frames/bridge.ts";
import { setNotice } from "../link/notice.ts";
import { frameBeneath, pointWithin, rectBetween, type Pointer } from "../frames/point.ts";
import { recording } from "../frames/recorder.ts";
import { setMark, setSelected } from "../frames/selection.ts";
import { beginGesture, endGesture, type Gesture } from "./gesture.ts";

// A smaller box, in the page's px, is a click and not an area.
const LEAST = 8;

type Drawn = { frame: string; from: { x: number; y: number }; area: Rect };

// While the tool is `armed`, a press on a page starts an area instead of
// selecting what is there. An area let go is `placing` until its page has said
// which element holds it.
type Tool = { is: "off" | "armed" } | ({ is: "drawing" | "placing" } & Drawn);

const OFF: Tool = { is: "off" };
const ARMED: Tool = { is: "armed" };

const [tool, setTool] = createSignal<Tool>(OFF);

// The pointer's hold on the area, from the press until the area is placed.
let current: Gesture | undefined;

// Whether the tool takes the presses on the pages.
export const isDrawing = () => tool().is === "armed" || tool().is === "drawing";

export function drawn(): Drawn | undefined {
  const now = tool();

  return now.is === "drawing" || now.is === "placing" ? now : undefined;
}

function turn(next: Tool) {
  const held = current;
  current = undefined;
  setTool(next);
  endGesture(held);
}

export const startDrawing = () => turn(ARMED);
export const stopDrawing = () => turn(OFF);

export function startArea(pointer: Pointer): boolean {
  const frame = frameBeneath(pointer);
  if (frame === undefined || frame === recording()) return false;

  const from = pointWithin(frame, pointer);
  if (!from) return false;

  const held = { cancel: stopDrawing };
  beginGesture(held);
  current = held;
  setTool({ is: "drawing", frame, from, area: { ...from, width: 0, height: 0 } });
  return true;
}

export function stretchArea(pointer: Pointer) {
  const now = tool();
  const to = now.is === "drawing" && pointWithin(now.frame, pointer);
  if (to) setTool({ ...now, area: rectBetween(now.from, to) });
}

// Selects the element that holds the area, and asks what should change in it.
export async function endArea() {
  const now = tool();
  if (now.is !== "drawing") return;

  const { frame, area } = now;
  if (area.width < LEAST || area.height < LEAST) return startDrawing();

  const held = current;
  setTool({ ...now, is: "placing" });
  const holder = await ask(frame, "holder", area).catch(() => null);
  // Escape can have dropped it since, or another gesture taken its place.
  if (held !== current) return;

  stopDrawing();
  if (!holder || holder.ref.at === "") {
    return setNotice("Nothing there comes from the project's source, so no note can point at it.");
  }

  const target = { frame, ...holder.ref };
  setSelected(target);
  setMark({ kind: "area", target, box: holder.area, isAsked: true });
}
