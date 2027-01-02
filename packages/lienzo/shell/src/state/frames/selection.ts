import { createMemo, createSignal } from "solid-js";
import type { NoteArea, NotePlace, Placed } from "../../../../src/protocol.ts";

export type Target = { frame: string; at: string; index: number };

export function isSame(one: Target | undefined, other: Target | undefined): boolean {
  return one?.frame === other?.frame && one?.at === other?.at && one?.index === other?.index;
}

// Where the user wants something new, beside or in the selected element.
export type Gap = { kind: "gap"; target: Target; place: NotePlace };

// A part of the page that the selected element holds, from its top left corner,
// in the page's px. `isAsked` when the user is about to say what should change
// there, and not when a note only shows its own.
export type Area = { kind: "area"; target: Target; box: NoteArea; isAsked: boolean };

export type Mark = Gap | Area;

// What is selected is one of these at a time. `gone` is an element that an edit
// made outside the canvas took away. More than one target only when all of them
// are stamped and in one frame, and a mark is about the last one.
type Chosen =
  | { kind: "nothing" | "gone" }
  | { kind: "frames"; ids: string[] }
  | { kind: "elements"; targets: Target[]; mark?: Mark };

const NOTHING: Chosen = { kind: "nothing" };

const [chosen, setChosen] = createSignal<Chosen>(NOTHING);

const framesOf = (ids: string[]): Chosen => (ids.length > 0 ? { kind: "frames", ids } : NOTHING);

const marked = (targets: Target[], mark: Mark | undefined): Chosen => ({
  kind: "elements",
  targets,
  mark: mark && isSame(mark.target, targets.at(-1)) ? mark : undefined,
});

export const selection = createMemo(
  () => {
    const now = chosen();

    return now.kind === "elements" ? now.targets : [];
  },
  {
    equals: (one, other) =>
      one.length === other.length && one.every((target, at) => isSame(target, other[at])),
  },
);

export const selectedFrames = createMemo(
  () => {
    const now = chosen();

    return now.kind === "frames" ? now.ids : [];
  },
  {
    equals: (one, other) =>
      one.length === other.length && one.every((id, place) => id === other[place]),
  },
);

// The one the panels read, which is the last one added.
export const selected = createMemo(() => selection().at(-1), { equals: isSame });

export const isGone = () => chosen().kind === "gone";

const mark = () => {
  const now = chosen();

  return now.kind === "elements" ? now.mark : undefined;
};

export function gap(): Gap | undefined {
  const now = mark();

  return now?.kind === "gap" ? now : undefined;
}

export function area(): Area | undefined {
  const now = mark();

  return now?.kind === "area" ? now : undefined;
}

export const [hovered, setHovered] = createSignal<Target | undefined>(undefined, {
  equals: isSame,
});

// The screens the user chose for an element's style edits, by its address.
export type Reach = { at: string; everywhere: boolean };

export const [chosenReach, setChosenReach] = createSignal<Reach>();

// A mark stays while its element is still the last one.
export function selectAll(targets: Target[]) {
  setChosen((was) =>
    targets.length === 0
      ? NOTHING
      : marked(targets, was.kind === "elements" ? was.mark : undefined),
  );
}

export const setSelected = (target: Target | undefined) => selectAll(target ? [target] : []);

// Takes the place of the last mark. One about an element that is not selected
// is dropped.
export function setMark(next: Mark | undefined) {
  setChosen((was) => (was.kind === "elements" ? marked(was.targets, next) : was));
}

// Does nothing once another has taken its place.
export function dropMark(done: Mark) {
  setChosen((was) =>
    was.kind === "elements" && was.mark === done ? marked(was.targets, undefined) : was,
  );
}

// Keeps what a change of the files left of the selected elements.
export function selectLeft(targets: Target[]) {
  if (targets.length > 0) selectAll(targets);
  else setChosen({ kind: "gone" });
}

export function selectFrames(ids: string[]) {
  setHovered(undefined);
  setChosen(framesOf(ids));
}

export function selectFrame(id: string, add = false) {
  const current = selectedFrames();
  selectFrames(
    add ? (current.includes(id) ? current.filter((one) => one !== id) : [...current, id]) : [id],
  );
}

// Takes frames out of the selection, and leaves selected elements as they are.
export function leaveFrames(isLeft: (id: string) => boolean) {
  setChosen((was) => (was.kind === "frames" ? framesOf(was.ids.filter((id) => !isLeft(id))) : was));
}

function joins(target: Target): boolean {
  const current = selected();

  return target.at !== "" && current?.frame === target.frame && current.at !== "";
}

export function select(target: Target | undefined, add: boolean) {
  if (!add) return setSelected(target);
  if (!target) return;
  if (!joins(target)) return setSelected(target);

  const others = selection().filter((one) => !isSame(one, target));
  selectAll(others.length < selection().length ? others : [...others, target]);
}

// Each element of the source once, however often the page draws it.
export const addressesOf = (targets: Target[]): string[] => [
  ...new Set(targets.map(({ at }) => at)),
];

export const addresses = () => addressesOf(selection());

let anchor: Omit<Target, "at"> | undefined;

export function isPlaced(data: unknown): data is Placed {
  return typeof data === "object" && data !== null && "at" in data;
}

export function follow({ at, with: others = [] }: Placed) {
  const current = selected();
  if (current) anchor = { frame: current.frame, index: current.index };

  const from = anchor;
  selectAll(at === null || !from ? [] : [at, ...others].map((one) => ({ ...from, at: one })));
}
