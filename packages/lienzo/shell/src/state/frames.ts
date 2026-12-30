import { batch } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type { ShownVersion } from "../../../src/protocol.ts";
import { recordFrames } from "./history.ts";
import { offerRestore } from "./notice.ts";
import { selected, selectedFrames, selectFrames, setFrameIds, setSelected } from "./selection.ts";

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
  // The frames its open versions pushed right, which come back once they close.
  aside?: Pushed[];
};

type Pushed = { id: string; from: number; to: number };
type FramePlace = Pick<Frame, "id" | "x" | "y"> & Partial<Frame>;

export type FrameBox = Pick<Frame, "x" | "y" | "width" | "height">;

// What a frame may be saved or seeded as: without a place it starts in the
// row, as before places existed.
export type SavedFrame = Omit<Frame, "x" | "y"> & Partial<Pick<Frame, "x" | "y">>;
type Snapshot = { frames: Frame[]; selected: string[] };

const KEY = "lienzo.frames";
export const FRAME_GAP = 80;
const starting: SavedFrame[] = [
  { id: "a", path: "/", width: 390, height: 844 },
  { id: "b", path: "/", width: 1280, height: 800 },
];

function saved(): Frame[] {
  let saved: SavedFrame[] = starting;
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(value)) saved = value;
  } catch {
    saved = starting;
  }

  let next = 0;
  return saved.map((frame) => {
    const x = Number.isFinite(frame.x) ? frame.x! : next;
    const y = Number.isFinite(frame.y) ? frame.y! : 0;
    next += frame.width + FRAME_GAP;
    return { ...frame, x, y };
  });
}

export const [frames, setFrames] = createStore<Frame[]>(saved());

// Where each frame shows its page or the picture of it, and the page itself
// while it runs.
export const surfaces = new Map<string, HTMLElement>();
export const documents = new Map<string, HTMLIFrameElement>();

function persist() {
  localStorage.setItem(KEY, JSON.stringify(frames));
}

export const frameSnapshot = () => JSON.stringify({ frames, selected: selectedFrames() });

function restoreChanges(restored: Frame[], from: Frame[]): Frame[] {
  const before = new Map(from.map((frame) => [frame.id, frame]));
  const current = new Map(frames.map((frame) => [frame.id, frame]));
  return restored.map((frame) => {
    const previous = before.get(frame.id);
    const now = current.get(frame.id);
    if (!previous || !now) return frame;
    const changed = Object.keys({ ...previous, ...frame }).filter((key) => {
      const field = key as keyof Frame;
      return JSON.stringify(frame[field]) !== JSON.stringify(previous[field]);
    });
    return {
      ...now,
      ...Object.fromEntries(changed.map((key) => [key, frame[key as keyof Frame]])),
    };
  });
}

export function restoreFrames(snapshot: string, from?: string) {
  const restored = JSON.parse(snapshot) as Snapshot;
  if (from)
    restored.frames = restoreChanges(restored.frames, (JSON.parse(from) as Snapshot).frames);
  const byId = new Map(restored.frames.map((frame) => [frame.id, frame]));
  const ids = restored.selected.filter((id) => byId.has(id));

  batch(() => {
    setFrames(reconcile(restored.frames, { key: "id" }));
    // An empty restored selection clears the frames only, so undoing a frame
    // step does not drop the element the person had selected.
    if (ids.length > 0) selectFrames(ids);
    else setFrameIds([]);
  });
  persist();
}

export function finishFrameChange(before: string) {
  persist();
  const after = frameSnapshot();
  if (JSON.stringify((JSON.parse(before) as Snapshot).frames) !== JSON.stringify(frames)) {
    recordFrames(before, after);
  }
}

let depth = 0;

// One user action is one history step: a call inside another records with the
// outermost one, not on its own.
export function changeFrames(change: () => void) {
  const outermost = depth === 0;
  const before = outermost ? frameSnapshot() : "";
  depth++;
  try {
    if (outermost) batch(change);
    else change();
  } finally {
    depth--;
  }
  if (outermost) finishFrameChange(before);
}

// Frames that go along with an edit of the source are no step of their own: one
// undo takes back what the person did, which is the edit.
export function followEdit(change: () => void) {
  depth++;
  try {
    batch(change);
  } finally {
    depth--;
  }
  persist();
}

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

export const overlapsFrame = (one: FrameBox, other: FrameBox, gap = 0) =>
  one.x < other.x + other.width + gap &&
  one.x + one.width + gap > other.x &&
  one.y < other.y + other.height + gap &&
  one.y + one.height + gap > other.y;

function freePlace(box: FrameBox, others: FrameBox[] = frames): FrameBox {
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

function beside(origin: Frame | undefined, width: number, height: number) {
  return freePlace({
    x: origin ? origin.x + origin.width + FRAME_GAP : 0,
    y: origin?.y ?? 0,
    width,
    height,
  });
}

export function addFrame(path: string, width: number): string {
  const id = crypto.randomUUID();
  const height = width < 600 ? 844 : 800;
  const origin =
    frames.find(({ id }) => id === (selectedFrames().at(-1) ?? selected()?.frame)) ?? frames.at(-1);
  changeFrames(() => {
    setFrames(frames.length, { id, path, ...beside(origin, width, height) });
    selectFrames([id]);
  });
  return id;
}

export const openedFrom = (origin: string) => frames.filter(({ of }) => of === origin);

function insertAfter(origin: Frame, frame: Frame) {
  const after = frames.findLastIndex(({ id, of }) => id === origin.id || of === origin.id);
  setFrames((list) => list.toSpliced(after + 1, 0, frame));
}

// The origin and its open versions that still stand in its row, left to right.
const rowOf = (origin: Frame) =>
  [origin, ...openedFrom(origin.id)]
    .filter(({ y }) => y === origin.y)
    .toSorted((one, other) => one.x - other.x);

// Moves the frames in the way of `row` along the axis, by `most` at the most,
// with the ones they would then cover, so that they keep their places to each
// other.
function pushAway(row: Frame[], axis: "x" | "y", most = Infinity): Pushed[] {
  const side = axis === "x" ? "width" : "height";
  const box = frameBounds(row);
  const withGap = (one: FrameBox) => ({ ...one, [side]: one[side] + FRAME_GAP });
  const others = frames.filter((frame) => !row.includes(frame) && frame[axis] >= box[axis]);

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

  for (const { id, to } of pushed.values()) setFrames((frame) => frame.id === id, axis, to);
  return [...pushed.values()];
}

// Makes room for the open versions of a frame, and remembers what it moved.
function pushAside(origin: Frame, most?: number) {
  const pushed = pushAway(rowOf(origin), "x", most);
  const before = new Map(origin.aside?.map((one) => [one.id, one]));

  for (const one of pushed) {
    const known = before.get(one.id);
    before.set(one.id, known?.to === one.from ? { ...one, from: known.from } : one);
  }
  if (pushed.length > 0) setFrames(({ id }) => id === origin.id, "aside", [...before.values()]);
}

// Puts back what the versions had pushed, now that they are closed. A frame
// the person moved since stays, and so does one whose old place is taken.
function bringBack(origin: Frame) {
  const pushed = (origin.aside ?? []).filter(({ id, to }) =>
    frames.some((frame) => frame.id === id && frame.x === to),
  );
  const staying = frames.filter(({ id }) => !pushed.some((one) => one.id === id));

  setFrames(({ id }) => id === origin.id, "aside", undefined);
  for (const { id, from } of pushed) {
    const frame = frames.find((one) => one.id === id)!;
    const isTaken = staying.some((other) => overlapsFrame({ ...frame, x: from }, other));
    if (!isTaken) setFrames((one) => one.id === id, "x", from);
  }
}

// Opens a frame for each version to the right of the origin's row.
export function openBeside(origin: Frame, versions: ShownVersion[]) {
  if (versions.length === 0) return;

  const { id: of, path, width, height, theme, y } = origin;
  changeFrames(() => {
    for (const shows of versions) {
      const row = frameBounds(rowOf(origin));
      const x = row.x + row.width + FRAME_GAP;
      insertAfter(origin, { id: crypto.randomUUID(), path, theme, shows, of, width, height, x, y });
    }
    pushAside(origin);
  });
}

export function openInTheme(origin: Frame, theme: string): string {
  const { path, width, height } = origin;
  const id = crypto.randomUUID();
  changeFrames(() => insertAfter(origin, { id, path, theme, ...beside(origin, width, height) }));
  return id;
}

const sized = (length: number) => Math.round(Math.min(8_000, Math.max(120, length)));

export function resize(frame: Frame, size: { width?: number; height?: number }, done = true) {
  const origin = frames.find(({ id }) => id === frame.of) ?? frame;
  const width = sized(size.width ?? frame.width);
  const height = sized(size.height ?? frame.height);
  const wider = width - frame.width;
  const taller = height - frame.height;

  // The versions of a frame share its size, and their row keeps its gaps. What
  // stands past the row makes room as it grows.
  const update = () => {
    const row = rowOf(origin);
    const places = row.map(({ id, x, y }, at) => ({ id, x: x + wider * at, y }));

    setFrames(({ id, of }) => id === origin.id || of === origin.id, { width, height });
    moveFrames(places);

    if (row.length > 1) pushAside(origin, wider * row.length);
    else pushAway(row, "x", wider);
    pushAway(row, "y", taller);
  };
  if (done) changeFrames(update);
  else batch(update);
}

export function moveFrames(places: FramePlace[]) {
  batch(() => {
    for (const place of places) setFrames((frame) => frame.id === place.id, place);
  });
}

// A resize by drag, which starts from the same frames on every move: one that
// shrinks back lets those it pushed away return.
export function resizeFrom(
  start: Frame[],
  frame: Frame,
  size: { width?: number; height?: number },
) {
  batch(() => {
    moveFrames(start);
    resize(frame, size, false);
  });
}

export function nudgeFrames(dx: number, dy: number) {
  const chosen = frames.filter(({ id }) => selectedFrames().includes(id));
  changeFrames(() => moveFrames(chosen.map(({ id, x, y }) => ({ id, x: x + dx, y: y + dy }))));
}

export function duplicateFrames() {
  const chosen = frames.filter(({ id }) => selectedFrames().includes(id));
  if (chosen.length === 0) return;
  const bounds = frameBounds(chosen);
  const place = freePlace({ ...bounds, x: bounds.x + bounds.width + FRAME_GAP });
  const ids = new Map(chosen.map(({ id }) => [id, crypto.randomUUID()]));
  const copies = chosen.map((frame) => ({
    ...(JSON.parse(JSON.stringify(frame)) as Frame),
    id: ids.get(frame.id)!,
    of: frame.of ? ids.get(frame.of) : undefined,
    aside: undefined,
    x: frame.x + place.x - bounds.x,
  }));
  changeFrames(() => {
    setFrames((list) => [...list, ...copies]);
    selectFrames(copies.map(({ id }) => id));
  });
}

export function tidyFrames() {
  const chosen = selectedFrames();
  const ordered = frames
    .filter(({ id }) => chosen.length === 0 || chosen.includes(id))
    .toSorted((a, b) => a.path.localeCompare(b.path) || a.width - b.width);
  const bounds = frameBounds(ordered);
  const placed = frames.filter((frame) => !ordered.includes(frame)).map((frame) => ({ ...frame }));
  let x = bounds.x;
  let y = bounds.y;
  let bottom = y;
  let path: string | undefined;

  changeFrames(() => {
    for (const frame of ordered) {
      if (path !== undefined && frame.path !== path) {
        x = bounds.x;
        y = bottom + FRAME_GAP * 2;
      }
      const place = freePlace({ x, y, width: frame.width, height: frame.height }, placed);
      moveFrames([{ id: frame.id, x: place.x, y: place.y }]);
      placed.push({ ...frame, ...place });
      x = place.x + frame.width + FRAME_GAP;
      bottom = Math.max(bottom, y + frame.height);
      path = frame.path;
    }
  });
}

export function setTheme(id: string, theme: string | undefined) {
  setFrames((frame) => frame.id === id, "theme", theme);
  persist();
}

export function setShows(id: string, shows: ShownVersion | undefined) {
  setFrames((frame) => frame.id === id, "shows", shows);
  persist();
}

export function removeFrames(ids: string[]) {
  if (!frames.some(({ id }) => ids.includes(id))) return;
  changeFrames(() => {
    const target = selected();
    if (target && ids.includes(target.frame)) setSelected(undefined);
    const remaining = selectedFrames().filter((id) => !ids.includes(id));
    setFrames((list) => list.filter((frame) => !ids.includes(frame.id)));
    for (const origin of frames.filter(({ aside }) => aside)) {
      if (openedFrom(origin.id).length === 0) bringBack(origin);
    }
    if (remaining.length > 0) selectFrames(remaining);
    else setFrameIds([]);
  });
}

export function removeSelectedFrames() {
  const count = selectedFrames().length;
  removeFrames(selectedFrames());
  offerRestore(count === 1 ? "Frame deleted." : `${count} frames deleted.`);
}
