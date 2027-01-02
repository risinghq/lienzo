import { createSignal } from "solid-js";
import { boxesOf } from "../frames/boxes.ts";
import { canvasGuides, setCanvasGuides, type Guides } from "../frames/canvas-guides.ts";
import { capture } from "./frame-drag.ts";
import type { Frame } from "../frames/frame-layout.ts";
import { changeFrames, frames } from "../frames/frames.ts";
import { RULER, showRulers } from "../frames/rulers.ts";
import { scrollOf } from "../frames/scrolls.ts";
import { selected, selectedFrames } from "../frames/selection.ts";
import { stage, view } from "../frames/view.ts";

type Axis = "x" | "y";
// `at` is in the px of the frame's page, or of the canvas when it has no frame.
export type GuideLine = { axis: Axis; at: number; frame?: string };

const SNAP = 5;
const SIZES = { x: "width", y: "height" } as const;

// The guide under the pointer, before it lands. `from` is the one it was.
type Dragged = { line: GuideLine; from?: GuideLine; isLeaving: boolean };
const [dragged, setDragged] = createSignal<Dragged>();
export { dragged };

export const isSameLine = (one: GuideLine | undefined, other: GuideLine) =>
  one?.axis === other.axis && one.at === other.at && one.frame === other.frame;

const linesOf = (guides: Guides | undefined, frame?: string): GuideLine[] =>
  (["x", "y"] as const).flatMap((axis) =>
    (guides?.[axis] ?? []).map((at) => ({ axis, at, frame })),
  );

export const guideLines = (): GuideLine[] => [
  ...linesOf(canvasGuides()),
  ...frames.flatMap((frame) => linesOf(frame.guides, frame.id)),
];

const frameOf = ({ frame }: GuideLine) => frames.find(({ id }) => id === frame);

const without = (guides: Guides, { axis, at }: GuideLine): Guides => ({
  ...guides,
  [axis]: guides[axis].filter((one) => one !== at),
});

const including = (guides: Guides, line: GuideLine): Guides => ({
  ...guides,
  [line.axis]: [...without(guides, line)[line.axis], line.at],
});

function changeOwner(list: Frame[], line: GuideLine, change: typeof including) {
  if (line.frame === undefined) {
    setCanvasGuides((guides) => change(guides, line));
    return;
  }

  const frame = list.find(({ id }) => id === line.frame);
  if (frame) frame.guides = change(frame.guides ?? { x: [], y: [] }, line);
}

// One step of the history, whichever of the two is missing.
function replaceGuide(from: GuideLine | undefined, to: GuideLine | undefined) {
  if (from && to && isSameLine(from, to)) return;

  changeFrames((list) => {
    if (from) changeOwner(list, from, without);
    if (to) changeOwner(list, to, including);
  });
}

export const removeGuide = (line: GuideLine) => replaceGuide(line, undefined);

export function nudgeGuide(line: GuideLine, by: number): GuideLine {
  const moved = { ...line, at: line.at + by };
  replaceGuide(line, moved);

  return moved;
}

// Where the screen shows a line, and the part of the screen it crosses. None
// when its page is scrolled past it.
export function onScreen(line: GuideLine) {
  const { zoom, ...origin } = view();
  const frame = frameOf(line);
  if (!frame) return { at: origin[line.axis] + line.at * zoom };

  const cross = line.axis === "x" ? "y" : "x";
  const inFrame = line.at - scrollOf(frame.id)[line.axis];
  if (inFrame < 0 || inFrame > frame[SIZES[line.axis]]) return undefined;

  return {
    at: origin[line.axis] + (frame[line.axis] + inFrame) * zoom,
    from: origin[cross] + frame[cross] * zoom,
    length: frame[SIZES[cross]] * zoom,
  };
}

const edgesOf = (start: number, length: number) => [start, start + length / 2, start + length];

// What a guide stops at: the edges and the middle of the selected element and
// of the frame, or of every frame on the open canvas.
function stops(axis: Axis, frame: Frame | undefined): number[] {
  const size = SIZES[axis];
  if (!frame) return frames.flatMap((one) => edgesOf(one[axis], one[size]));

  const scroll = scrollOf(frame.id)[axis];
  const box = selected()?.frame === frame.id ? boxesOf(frame.id)?.selected : undefined;

  return [...edgesOf(scroll, frame[size]), ...(box ? edgesOf(box[axis] + scroll, box[size]) : [])];
}

const isInside = (frame: Frame, { x, y }: { x: number; y: number }) =>
  x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height;

const tenths = (value: number) => Math.round(value * 10) / 10;

// The line at the pointer. Over a page it is the page's own.
function lineAt(axis: Axis, event: PointerEvent): GuideLine {
  const { x, y, zoom } = view();
  const point = { x: (event.clientX - x) / zoom, y: (event.clientY - y) / zoom };
  const frame = frames.findLast((one) => isInside(one, point));
  const at = frame ? point[axis] - frame[axis] + scrollOf(frame.id)[axis] : point[axis];

  const isFree = event.ctrlKey || event.metaKey;
  const near = isFree
    ? undefined
    : stops(axis, frame)
        .filter((stop) => Math.abs(stop - at) <= SNAP / zoom)
        .toSorted((one, other) => Math.abs(one - at) - Math.abs(other - at))[0];

  return { axis, at: near === undefined ? Math.round(at) : tenths(near), frame: frame?.id };
}

// Pulls a guide out of a ruler, or moves the one it is given. Back on its
// ruler it goes.
export function dragGuide(event: PointerEvent, axis: Axis, from?: GuideLine) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();

  const start = { x: event.clientX, y: event.clientY };
  let hasMoved = false;

  capture(
    event,
    (moved) => {
      hasMoved ||= Math.hypot(moved.clientX - start.x, moved.clientY - start.y) > 2;
      if (!hasMoved) return;

      const isLeaving = (axis === "x" ? moved.clientX : moved.clientY) < RULER;
      setDragged({ line: lineAt(axis, moved), from, isLeaving });
    },
    (isCancelled) => {
      const last = dragged();
      setDragged(undefined);
      if (!last || isCancelled) return;

      replaceGuide(from, last.isLeaving ? undefined : last.line);
    },
  );
}

// Without a pointer: through the middle of what is selected, or of the canvas
// in view.
export function addGuide(axis: Axis) {
  showRulers(true);

  const frame = frames.find(({ id }) => id === (selected()?.frame ?? selectedFrames().at(-1)));
  const box = frame && boxesOf(frame.id)?.selected;
  const size = SIZES[axis];
  const middle = () => {
    if (frame && box) return box[axis] + box[size] / 2 + scrollOf(frame.id)[axis];
    if (frame) return frame[size] / 2 + scrollOf(frame.id)[axis];

    const room = axis === "x" ? stage.surface!.clientWidth : stage.surface!.clientHeight;
    return (room / 2 - view()[axis]) / view().zoom;
  };

  replaceGuide(undefined, { axis, at: Math.round(middle()), frame: frame?.id });
}

export const hasGuides = () => guideLines().length > 0;

export function removeGuides() {
  changeFrames((list) => {
    setCanvasGuides({ x: [], y: [] });
    for (const frame of list) frame.guides = undefined;
  });
}
