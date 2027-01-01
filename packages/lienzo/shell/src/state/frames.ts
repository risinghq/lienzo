import { createStore, flush, reconcile } from "solid-js";
import type { ShownVersion } from "../../../src/protocol.ts";
import { canvasGuides, persistGuides, setCanvasGuides, type Guides } from "./canvas-guides.ts";
import {
  bringBack,
  frameBounds,
  freeBeside,
  freePlace,
  FRAME_GAP,
  insertAfter,
  place,
  resizeIn,
  tidy,
  versionsIn,
  type Frame,
  type FramePlace,
  type FrameSize,
} from "./frame-layout.ts";
import { recordFrames } from "./history.ts";
import { offerRestore } from "./notice.ts";
import { selected, selectedFrames, selectFrames, setFrameIds, setSelected } from "./selection.ts";

export type { Frame } from "./frame-layout.ts";

// What a frame may be saved or seeded as: without a place it starts in the
// row, as before places existed.
export type SavedFrame = Omit<Frame, "x" | "y"> & Partial<Pick<Frame, "x" | "y">>;
type Snapshot = { frames: Frame[]; guides: Guides; selected: string[] };

const KEY = "lienzo.frames";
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

const [frames, setFrames] = createStore<Frame[]>(saved());
export { frames };

// Where each frame shows its page or the picture of it, and the page itself
// while it runs.
export const surfaces = new Map<string, HTMLElement>();
export const documents = new Map<string, HTMLIFrameElement>();

type Change = (list: Frame[]) => void;

function persist() {
  localStorage.setItem(KEY, JSON.stringify(frames));
  persistGuides();
}

// What reads the frames after this reads them changed.
function edit(change: Change) {
  setFrames((list) => void change(list));
  flush();
}

export const frameSnapshot = () =>
  JSON.stringify({ frames, guides: canvasGuides(), selected: selectedFrames() } satisfies Snapshot);

// Whether two snapshots are the same but for what is selected.
function isSameCanvas(one: string, other: string): boolean {
  const drawn = (snapshot: string) => {
    const { frames, guides } = JSON.parse(snapshot) as Snapshot;
    return JSON.stringify([frames, guides]);
  };

  return drawn(one) === drawn(other);
}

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
  const left = from === undefined ? undefined : (JSON.parse(from) as Snapshot);
  if (left) restored.frames = restoreChanges(restored.frames, left.frames);
  const byId = new Map(restored.frames.map((frame) => [frame.id, frame]));
  const ids = restored.selected.filter((id) => byId.has(id));

  // An empty restored selection clears the frames only, so undoing a frame
  // step does not drop the element the person had selected.
  if (ids.length > 0) selectFrames(ids);
  else setFrameIds([]);
  const target = selected();
  if (target && !byId.has(target.frame)) setSelected(undefined);

  if (JSON.stringify(restored.guides) !== JSON.stringify(left?.guides)) {
    setCanvasGuides(restored.guides);
  }
  edit(reconcile(restored.frames, "id"));
  persist();
}

export function finishFrameChange(before: string) {
  persist();
  const after = frameSnapshot();
  if (!isSameCanvas(before, after)) recordFrames(before, after);
}

// One change is one step of the history, whatever it does to the frames.
export function changeFrames(change: Change) {
  const before = frameSnapshot();
  edit(change);
  finishFrameChange(before);
}

// Frames that go along with an edit of the source are no step of their own: one
// undo takes back what the person did, which is the edit.
export function followEdit(change: Change) {
  edit(change);
  persist();
}

export function addFrame(path: string, width: number): string {
  const id = crypto.randomUUID();
  const height = width < 600 ? 844 : 800;
  const near = selectedFrames().at(-1) ?? selected()?.frame;
  const origin = frames.find((frame) => frame.id === near) ?? frames.at(-1);
  const box = freeBeside(frames, origin, { width, height });

  changeFrames((list) => {
    list.push({ id, path, ...box });
    selectFrames([id]);
  });
  return id;
}

export const openedFrom = (origin: string) => versionsIn(frames, origin);

export function openInTheme(origin: Frame, theme: string): string {
  const id = crypto.randomUUID();
  const box = freeBeside(frames, origin, origin);
  changeFrames((list) => insertAfter(list, origin.id, { id, path: origin.path, theme, ...box }));

  return id;
}

export const resize = (id: string, size: FrameSize) =>
  changeFrames((list) => resizeIn(list, id, size));

export type Side = "x" | "y" | "width" | "height";

const PIXELS = /^(-?[\d.]+)px$/;

function setSide(list: Frame[], ids: string[], side: Side, value: string) {
  const length = Number(PIXELS.exec(value)?.[1] ?? NaN);
  if (Number.isNaN(length)) return;

  for (const id of ids) {
    if (side === "width" || side === "height") resizeIn(list, id, { [side]: length });
    else place(list, [{ id, [side]: Math.round(length) }]);
  }
}

// A side of frames that shows on the canvas while its length is still being
// chosen. Each length starts from the frames as they were, and the one kept is
// one step.
export function trySides(chosen: string[], side: Side) {
  const ids = [...chosen];
  const before = frameSnapshot();
  const start = frames.map((frame) => ({ aside: undefined, ...frame }));

  const change = (then: Change) =>
    edit((list) => {
      place(list, start);
      then(list);
    });
  const show = (value: string) => change((list) => setSide(list, ids, side, value));

  return {
    show,
    // Whether the frames took the length as it is: a frame has a least size.
    async keep(value: string) {
      show(value);
      finishFrameChange(before);

      return {
        ok: frames.every((frame) => !ids.includes(frame.id) || `${frame[side]}px` === value),
      };
    },
    drop: () => change(() => {}),
  };
}

export const writeSide = (ids: string[], side: Side, value: string) =>
  trySides(ids, side).keep(value);

export const moveFrames = (places: FramePlace[]) => edit((list) => place(list, places));

// A resize by drag, which starts from the same frames on every move: one that
// shrinks back lets those it pushed away return.
export const resizeFrom = (start: Frame[], id: string, size: FrameSize) =>
  edit((list) => {
    place(list, start);
    resizeIn(list, id, size);
  });

export function nudgeFrames(dx: number, dy: number) {
  const chosen = selectedFrames();
  changeFrames((list) => {
    for (const frame of list.filter(({ id }) => chosen.includes(id))) {
      frame.x += dx;
      frame.y += dy;
    }
  });
}

export function duplicateFrames() {
  const chosen = frames.filter(({ id }) => selectedFrames().includes(id));
  if (chosen.length === 0) return;
  const bounds = frameBounds(chosen);
  const free = freePlace({ ...bounds, x: bounds.x + bounds.width + FRAME_GAP }, frames);
  const ids = new Map(chosen.map(({ id }) => [id, crypto.randomUUID()]));
  const copies = chosen.map((frame) => ({
    ...(JSON.parse(JSON.stringify(frame)) as Frame),
    id: ids.get(frame.id)!,
    of: frame.of ? ids.get(frame.of) : undefined,
    aside: undefined,
    x: frame.x + free.x - bounds.x,
  }));
  changeFrames((list) => {
    list.push(...copies);
    selectFrames(copies.map(({ id }) => id));
  });
}

export function tidyFrames() {
  const chosen = selectedFrames();
  changeFrames((list) => tidy(list, chosen));
}

export const setThemes = (ids: string[], theme: string | undefined) =>
  followEdit((list) =>
    place(
      list,
      ids.map((id) => ({ id, theme })),
    ),
  );

export const setTheme = (id: string, theme: string | undefined) => setThemes([id], theme);

export function setShows(id: string, shows: ShownVersion | undefined) {
  followEdit((list) => place(list, [{ id, shows }]));
}

// Takes frames out of a draft, and out of the selection.
export function dropFrames(list: Frame[], ids: string[]) {
  if (!list.some(({ id }) => ids.includes(id))) return;

  const left = list.filter(({ id }) => !ids.includes(id));
  list.splice(0, list.length, ...left);
  for (const origin of left) {
    if (origin.aside && versionsIn(list, origin.id).length === 0) bringBack(list, origin);
  }

  const target = selected();
  if (target && ids.includes(target.frame)) setSelected(undefined);
  setFrameIds((chosen) => chosen.filter((id) => !ids.includes(id)));
}

export const removeFrames = (ids: string[]) => changeFrames((list) => dropFrames(list, ids));

export function removeSelectedFrames() {
  const count = selectedFrames().length;
  removeFrames(selectedFrames());
  offerRestore(count === 1 ? "Frame deleted." : `${count} frames deleted.`);
}
