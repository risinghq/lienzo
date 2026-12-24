import { createResource, createRoot, createSignal } from "solid-js";
import type { Ref } from "../../../src/bridge/protocol.ts";
import type { FlippedData, NoteData, NotePlace, Result } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { revision, send } from "./edits.ts";
import { frames } from "./frames.ts";
import { setNotice } from "./notice.ts";
import { setPanel } from "./panel.ts";
import { selection, setSelection, type Target } from "./selection.ts";

async function listed(): Promise<NoteData[]> {
  const result = await read("note.list", { resolved: "true" }).catch(() => undefined);

  return result?.ok ? (result.data as NoteData[]) : [];
}

const [answer] = createRoot(() => createResource(revision, listed));

export const notes = () => answer.latest ?? [];
export const unresolved = () => notes().filter(({ state }) => state !== "resolved");

// The nodes to pin, each once however many notes are on it.
export function pins(): Ref[] {
  const refs = unresolved().flatMap(({ elements }) =>
    elements.filter(({ lost }) => !lost).map(({ at, index }) => ({ at, index })),
  );

  return [...new Map(refs.map((ref) => [`${ref.at}#${ref.index}`, ref])).values()];
}

export const notesOn = (ref: Ref) =>
  unresolved().filter(({ elements }) =>
    elements.some(({ at, index, lost }) => !lost && at === ref.at && index === ref.index),
  );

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

const namesOf = (images: string[]): { images?: string } =>
  images.length > 0 ? { images: JSON.stringify(images) } : {};

export function addNote(
  targets: Target[],
  text: string,
  images: string[] = [],
  wish: { place?: NotePlace; versions?: string } = {},
): Promise<Result> {
  const frame = frames.find(({ id }) => id === targets[0]?.frame);
  const page = frame && {
    page: frame.path,
    width: `${frame.width}`,
    height: `${frame.height}`,
  };

  return send("note.add", {
    elements: JSON.stringify(targets.map(({ at, index }) => ({ at, index }))),
    text,
    ...namesOf(images),
    ...wish,
    ...page,
  });
}

export const reply = (id: number, text: string, images: string[]) =>
  send("note.reply", { id: `${id}`, text, ...namesOf(images) });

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
export function selectNote({ elements, page }: NoteData) {
  const seen = frames.find(({ path, width }) => path === page?.path && width === page.width);
  const frame = seen?.id ?? selection().at(-1)?.frame ?? frames[0]?.id;
  if (frame === undefined) return;

  const targets = elements.flatMap(({ at, index, lost }) => (lost ? [] : [{ frame, at, index }]));
  if (targets.length > 0) setSelection(targets);
}
