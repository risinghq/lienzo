import type { Flow } from "../../../src/project/step.ts";
import type { DataState, ShownVersion } from "../../../src/protocol.ts";
import type { Guides } from "./canvas-guides.ts";

export type Frame = {
  id: string;
  path: string;
  width: number;
  height: number;
  x: number;
  y: number;
  shows?: ShownVersion;
  of?: string;
  theme?: string;
  data?: DataState;
  flow?: Flow;
  // The frames its open versions pushed right, which come back once they close.
  aside?: Pushed[];
  guides?: Guides;
};

type Pushed = { id: string; from: number; to: number };
export type NewFrame = Omit<Frame, "id" | "x" | "y" | "of" | "aside" | "guides">;
export type FramePlace = Pick<Frame, "id"> & Partial<Frame>;
export type FrameSize = { width?: number; height?: number };

export type FrameBox = Pick<Frame, "x" | "y" | "width" | "height">;

export const FRAME_GAP = 80;

export function frameBounds(boxes: FrameBox[]): FrameBox {
  if (boxes.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

const overlapsFrame = (one: FrameBox, other: FrameBox, gap = 0) =>
  one.x < other.x + other.width + gap &&
  one.x + one.width + gap > other.x &&
  one.y < other.y + other.height + gap &&
  one.y + one.height + gap > other.y;

export function freePlace(box: FrameBox, others: FrameBox[]): FrameBox {
  let place = { ...box };
  for (;;) {
    const collisions = others.filter((other) => overlapsFrame(place, other, FRAME_GAP));
    if (collisions.length === 0) return place;
    place = {
      ...place,
      x: Math.max(...collisions.map((other) => other.x + other.width + FRAME_GAP)),
    };
  }
}

export function freeBeside(
  list: Frame[],
  origin: Frame | undefined,
  { width, height }: Pick<Frame, "width" | "height">,
): FrameBox {
  const x = origin ? origin.x + origin.width + FRAME_GAP : 0;

  return freePlace({ x, y: origin?.y ?? 0, width, height }, list);
}

// Everything below edits the list it is given: the draft of one change to the
// frames, where each step reads what the one before it wrote.

export const versionsIn = (list: Frame[], origin: string) => list.filter(({ of }) => of === origin);

export function insertAfter(list: Frame[], origin: string, frame: Frame) {
  const after = list.findLastIndex(({ id, of }) => id === origin || of === origin);
  list.splice(after + 1, 0, frame);
}

export function place(list: Frame[], places: FramePlace[]) {
  for (const { id, ...rest } of places) {
    const frame = list.find((one) => one.id === id);
    if (frame) Object.assign(frame, rest);
  }
}

// The origin and its open versions that still stand in its row, left to right.
const rowOf = (list: Frame[], origin: Frame) =>
  [origin, ...versionsIn(list, origin.id)]
    .filter(({ y }) => y === origin.y)
    .toSorted((one, other) => one.x - other.x);

// Moves the frames in the way of `row` along the axis, by `most` at the most,
// with the ones they would then cover, so that they keep their places to each
// other.
function pushAway(list: Frame[], row: Frame[], axis: "x" | "y", most = Infinity): Pushed[] {
  const side = axis === "x" ? "width" : "height";
  const box = frameBounds(row);
  const withGap = (one: FrameBox) => ({ ...one, [side]: one[side] + FRAME_GAP });
  const own = new Set(row.map(({ id }) => id));
  const others = list.filter((frame) => !own.has(frame.id) && frame[axis] >= box[axis]);

  let hit = others.filter((other) => overlapsFrame(withGap(box), other));
  const needed = box[axis] + box[side] + FRAME_GAP - Math.min(...hit.map((frame) => frame[axis]));
  const by = Math.min(needed, most);
  if (hit.length === 0 || by <= 0) return [];

  const pushed = new Map<string, Pushed>();
  while (hit.length > 0) {
    for (const { id, [axis]: from } of hit) pushed.set(id, { id, from, to: from + by });

    const moved = others
      .filter(({ id }) => pushed.has(id))
      .map((frame) => withGap({ ...frame, [axis]: frame[axis] + by }));
    hit = others.filter(
      (other) => !pushed.has(other.id) && moved.some((one) => overlapsFrame(one, other)),
    );
  }

  for (const frame of others) frame[axis] = pushed.get(frame.id)?.to ?? frame[axis];
  return [...pushed.values()];
}

// Makes room for the open versions of a frame, and remembers what it moved.
function pushAside(list: Frame[], origin: Frame, most?: number) {
  const pushed = pushAway(list, rowOf(list, origin), "x", most);
  if (pushed.length === 0) return;

  const before = new Map(origin.aside?.map((one) => [one.id, { ...one }]));
  for (const one of pushed) {
    const known = before.get(one.id);
    before.set(one.id, known?.to === one.from ? { ...one, from: known.from } : one);
  }
  origin.aside = [...before.values()];
}

// Puts back what the versions had pushed, now that they are closed. A frame
// the person moved since stays, and so does one whose old place is taken.
export function bringBack(list: Frame[], origin: Frame) {
  const places = new Map(origin.aside?.map(({ id, from, to }) => [id, { from, to }]));
  origin.aside = undefined;

  const pushed = list.filter(({ id, x }) => places.get(id)?.to === x);
  const staying = list.filter((frame) => !pushed.includes(frame));
  for (const frame of pushed) {
    const { from } = places.get(frame.id)!;
    const isTaken = staying.some((other) => overlapsFrame({ ...frame, x: from }, other));
    if (!isTaken) frame.x = from;
  }
}

// Opens a frame for each version to the right of the origin's row.
export function openBeside(list: Frame[], origin: string, versions: ShownVersion[]) {
  const from = list.find(({ id }) => id === origin);
  if (!from || versions.length === 0) return;

  const { path, width, height, theme, y } = from;
  for (const shows of versions) {
    const row = frameBounds(rowOf(list, from));
    const x = row.x + row.width + FRAME_GAP;
    const id = crypto.randomUUID();
    insertAfter(list, origin, { id, path, theme, shows, of: origin, width, height, x, y });
  }
  pushAside(list, from);
}

// Opens frames in rows around the origin: the first row goes on to its right,
// and the others start below it. What stood there moves aside.
export function openBlock(list: Frame[], origin: string, [beside = [], ...below]: NewFrame[][]) {
  const from = list.find(({ id }) => id === origin);
  if (!from) return;

  const block = [from];

  function add(row: NewFrame[], left: number, y: number) {
    let x = left;
    for (const view of row) {
      const frame = { ...view, id: crypto.randomUUID(), x, y };
      list.push(frame);
      block.push(frame);
      x += view.width + FRAME_GAP;
    }
  }

  add(beside, from.x + from.width + FRAME_GAP, from.y);
  for (const row of below) {
    const { y, height } = frameBounds(block);
    add(row, from.x, y + height + FRAME_GAP * 2);
  }

  pushAway(list, block, "x");
  pushAway(list, block, "y");
}

const sized = (length: number) => Math.round(Math.min(8_000, Math.max(120, length)));

// The versions of a frame share its size, and their row keeps its gaps. What
// stands past the row makes room as it grows.
export function resizeIn(list: Frame[], id: string, size: FrameSize) {
  const frame = list.find((one) => one.id === id);
  if (!frame) return;

  const origin = list.find((one) => one.id === frame.of) ?? frame;
  const width = sized(size.width ?? frame.width);
  const height = sized(size.height ?? frame.height);
  const wider = width - frame.width;
  const taller = height - frame.height;

  const row = rowOf(list, origin);
  for (const one of [origin, ...versionsIn(list, origin.id)]) Object.assign(one, { width, height });
  row.forEach((one, at) => {
    one.x += wider * at;
  });

  if (row.length > 1) pushAside(list, origin, wider * row.length);
  else pushAway(list, row, "x", wider);
  pushAway(list, row, "y", taller);
}

// Lays the frames out in rows, one for each page, from where the first stands.
export function tidy(list: Frame[], chosen: string[]) {
  const ordered = list
    .filter(({ id }) => chosen.length === 0 || chosen.includes(id))
    .toSorted((a, b) => a.path.localeCompare(b.path) || a.width - b.width);
  const bounds = frameBounds(ordered);
  const placed: FrameBox[] = list
    .filter((frame) => !ordered.includes(frame))
    .map((frame) => ({ ...frame }));
  let x = bounds.x;
  let y = bounds.y;
  let bottom = y;
  let path: string | undefined;

  for (const frame of ordered) {
    if (path !== undefined && frame.path !== path) {
      x = bounds.x;
      y = bottom + FRAME_GAP * 2;
    }

    const { width, height } = frame;
    const free = freePlace({ x, y, width, height }, placed);
    frame.x = free.x;
    frame.y = free.y;

    placed.push(free);
    x = free.x + width + FRAME_GAP;
    bottom = Math.max(bottom, y + height);
    path = frame.path;
  }
}
