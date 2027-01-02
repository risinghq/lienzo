import { createSignal } from "solid-js";
import type { Ref } from "../../../../src/bridge/protocol.ts";
import {
  isFile,
  shownOn,
  type FlippedData,
  type NoteData,
  type NotePlace,
  type Result,
} from "../../../../src/protocol.ts";
import { expect, read } from "../../api.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { revision, send } from "../source/edits.ts";
import { frames } from "../frames/frames.ts";
import { offerNote, setNotice } from "../link/notice.ts";
import { isOpen, panel, setPanel } from "../frames/panel.ts";
import { selectAll, selection, setMark, type Area, type Target } from "../frames/selection.ts";

async function listed(): Promise<NoteData[]> {
  const result = await read("note.list", { resolved: "true" }).catch(() => undefined);

  return result?.ok ? (result.data as NoteData[]) : [];
}

const answer = createAnswer(() => {
  revision();

  return listed();
});

export const notes = () => answer() ?? [];
export const unresolved = () => notes().filter(({ state }) => state !== "resolved");

// The nodes to pin, each once however many notes are on it.
export function pins(): Ref[] {
  const refs = unresolved().flatMap((note) =>
    shownOn(note).map(({ at, index }) => ({ at, index })),
  );

  return [...new Map(refs.map((ref) => [`${ref.at}#${ref.index}`, ref])).values()];
}

export const notesOn = (ref: Ref) =>
  unresolved().filter((note) =>
    shownOn(note).some(({ at, index }) => at === ref.at && index === ref.index),
  );

// The agents that start on a note by themselves.
export const [listening, setListening] = createSignal<string[]>([]);

// The note the panel brings into view.
export const [shownNote, setShownNote] = createSignal<number>();

// Whether the panel lists the resolved notes too.
export const [showsDone, setShowsDone] = createSignal(false);

export function showNote(id: number) {
  if (notes().find((note) => note.id === id)?.state === "resolved") setShowsDone(true);
  setPanel("notes");
  setShownNote(id);
}

export const noted = () => selection().filter(({ at }) => at !== "");

const namesOf = (attached: string[]) => ({
  images: JSON.stringify(attached.filter((name) => !isFile(name))),
  files: JSON.stringify(attached.filter(isFile)),
});

// Hears that a person starts a note on a frame's page.
export function begin(frame: string | undefined) {
  const page = frames.find(({ id }) => id === frame);
  if (page) expect({ path: page.path, width: page.width, height: page.height });
}

export async function addNote(
  targets: Target[],
  text: string,
  attached: string[] = [],
  wish: { place?: NotePlace; versions?: string; area?: string } = {},
): Promise<Result> {
  const frame = frames.find(({ id }) => id === targets[0]?.frame);
  const page = frame && {
    page: frame.path,
    width: `${frame.width}`,
    height: `${frame.height}`,
  };

  const result = await send("note.add", {
    elements: JSON.stringify(targets.map(({ at, index }) => ({ at, index }))),
    text,
    ...namesOf(attached),
    ...wish,
    ...page,
  });
  const showsNotes = isOpen() && panel() === "notes";
  if (result.ok && !showsNotes && listening().length === 0) {
    const { id } = result.data as NoteData;
    offerNote(`Note ${id} waits for an agent.`, id);
  }

  return result;
}

// The page says what the area covers as the note is left, since an edit can move
// the source under an open form.
export async function addAreaNote({ target, box }: Area, text: string, attached: string[]) {
  const { frame, at, index } = target;
  const covered = await ask(frame, "covered", { ref: { at, index }, area: box }).catch(() => []);
  const targets = [target, ...covered.map((ref) => ({ frame, ...ref }))];

  return addNote(targets, text, attached, { area: JSON.stringify(box) });
}

export const reply = (id: number, text: string, attached: string[]) =>
  send("note.reply", { id: `${id}`, text, ...namesOf(attached) });

export const stop = (id: number) => send("note.stop", { id: `${id}` });

export const resolve = (id: number) => send("note.resolve", { id: `${id}` });

export async function flipChanges({ id, changed }: NoteData) {
  const result = await send(changed?.undone ? "note.redo" : "note.undo", { id: `${id}` });
  if (!result.ok) return;

  const { left } = result.data as FlippedData;
  if (left.length > 0) setNotice(`Left as they are, changed since: ${left.join(", ")}`);
}

// Selects the note's elements in the frame it was left in, or else in the one
// that holds the selection, or the first.
export function selectNote(note: NoteData) {
  const { page, area: box } = note;
  const seen = frames.find(({ path, width }) => path === page?.path && width === page.width);
  const frame = seen?.id ?? selection().at(-1)?.frame ?? frames[0]?.id;
  if (frame === undefined) return;

  const targets = shownOn(note).map(({ at, index }) => ({ frame, at, index }));
  const [target] = targets;
  if (!target) return;

  selectAll(targets);
  setMark(box && { kind: "area", target, box, isAsked: false });
}
