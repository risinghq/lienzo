import { batch, createMemo, createSignal } from "solid-js";
import type { Followed, Moved, NoteArea, NotePlace, Placed } from "../../../src/protocol.ts";
import { parseLocation } from "../../../src/source/location.ts";

export type Target = { frame: string; at: string; index: number };

export function isSame(one: Target | undefined, other: Target | undefined): boolean {
  return one?.frame === other?.frame && one?.at === other?.at && one?.index === other?.index;
}

// More than one target only when all of them are stamped and in one frame.
const [selection, setElements] = createSignal<Target[]>([], {
  equals: (one, other) =>
    one.length === other.length && one.every((target, at) => isSame(target, other[at])),
});
export { selection };

const [selectedFrames, setFrameIds] = createSignal<string[]>([]);
export { selectedFrames, setFrameIds };

export function setSelection(value: Target[] | ((current: Target[]) => Target[])) {
  return batch(() => {
    const targets = setElements(value);
    if (targets.length > 0) setFrameIds([]);
    return targets;
  });
}

export function selectFrames(ids: string[]) {
  batch(() => {
    setSelected(undefined);
    setHovered(undefined);
    setFrameIds(ids);
  });
}

export function selectFrame(id: string, add = false) {
  const current = selectedFrames();
  selectFrames(
    add ? (current.includes(id) ? current.filter((one) => one !== id) : [...current, id]) : [id],
  );
}

// The one the panels read, which is the last one added.
export const selected = createMemo(() => selection().at(-1), undefined, { equals: isSame });

export const [hovered, setHovered] = createSignal<Target | undefined>(undefined, {
  equals: isSame,
});

// The screens the user chose for an element's style edits, by its location.
export type Reach = { at: string; everywhere: boolean };

export const [chosenReach, setChosenReach] = createSignal<Reach>();

// Where the user wants something new, beside or in the selected element.
// Another selection leaves it behind.
export type Gap = { target: Target; place: NotePlace };
const [chosenGap, setGap] = createSignal<Gap>();
export { setGap };

export function gap() {
  const chosen = chosenGap();

  return chosen && isSame(chosen.target, selected()) ? chosen : undefined;
}

// A part of the page that the selected element holds, from its top left corner,
// in the page's px. `isAsked` when the user is about to say what should change
// there, and not when a note only shows its own.
export type Area = { target: Target; box: NoteArea; isAsked: boolean };
const [chosenArea, setArea] = createSignal<Area>();
export { setArea };

export function area() {
  const chosen = chosenArea();

  return chosen && isSame(chosen.target, selected()) ? chosen : undefined;
}

// Whether an edit made outside the canvas took the selected element away.
export const [isGone, setIsGone] = createSignal(false);

export function selectAll(targets: Target[]) {
  setFrameIds([]);
  setIsGone(false);
  setArea(undefined);
  setSelection(targets);
}

export const setSelected = (target: Target | undefined) => selectAll(target ? [target] : []);

function joins(target: Target): boolean {
  const current = selected();

  return target.at !== "" && current?.frame === target.frame && current.at !== "";
}

export function select(target: Target | undefined, add: boolean) {
  if (!add) return setSelected(target);
  if (!target) return;
  if (!joins(target)) return setSelected(target);

  const others = selection().filter((one) => !isSame(one, target));
  setSelection(others.length < selection().length ? others : [...others, target]);
}

// Each selected location once, the last of a file first: an edit shifts the
// locations after it.
export function locations(): string[] {
  const places = [...new Set(selection().map(({ at }) => at))].map((at) => ({
    at,
    ...parseLocation(at),
  }));

  return places.sort((a, b) => b.line - a.line || b.column - a.column).map(({ at }) => at);
}

let anchor: Omit<Target, "at"> | undefined;

export function isPlaced(data: unknown): data is Placed {
  return typeof data === "object" && data !== null && "at" in data;
}

export function isFollowed(data: unknown): data is Followed {
  return typeof data === "object" && data !== null && "moved" in data;
}

export function follow({ at }: Placed) {
  const current = selected();
  if (current) anchor = { frame: current.frame, index: current.index };

  setSelected(at === null || !anchor ? undefined : { ...anchor, at });
}

export function placeIn(moved: Moved[], at: string): string | null {
  const move = moved.find(({ from }) => from === at);

  return move ? move.to : at;
}

function movedWith<Chosen extends { target: Target }>(chosen: Chosen | undefined, moved: Moved[]) {
  const at = chosen && placeIn(moved, chosen.target.at);

  return chosen && at ? { ...chosen, target: { ...chosen.target, at } } : undefined;
}

export function followMoved({ moved }: Followed) {
  batch(() => {
    setSelection((targets) =>
      targets.flatMap((target) => {
        const at = placeIn(moved, target.at);
        return at === null ? [] : [{ ...target, at }];
      }),
    );
    setGap((chosen) => movedWith(chosen, moved));
    setArea((chosen) => movedWith(chosen, moved));
    setChosenReach((chosen) => {
      const at = chosen && placeIn(moved, chosen.at);
      return chosen && at ? { ...chosen, at } : undefined;
    });
  });
}
