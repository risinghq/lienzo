import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import type { NoteData, NoteElement, NoteMessage } from "../protocol.ts";
import { fileOf, offsetOf } from "../source/location.ts";
import { addressesIn, idOf, locate } from "./address.ts";
import type { About, Project } from "./project.ts";
import { clipped } from "./title.ts";
import { stateFolder } from "./state.ts";
import {
  endTurn,
  flipTurn,
  isRunning,
  nextTurn,
  passTurn,
  restartTurn,
  type Turn,
} from "./turn.ts";

// A part of a page: a box in the window once the page is scrolled to `top`.
export type Region = { x: number; y: number; width: number; height: number; top: number };

type Pictures = { before: string; region: Region; after?: string };

// A note as it is kept. Its elements are named by their ids, so an edit moves
// nothing here.
type Stored = Omit<NoteData, "elements" | "changed" | "agent" | "pictures"> & {
  elements: Pick<NoteElement, "at" | "index">[];
  agent?: string;
  turn?: Turn;
  pictures?: Pictures;
};
type Book = { next: number; notes: Stored[] };

export type Words = Pick<NoteMessage, "text" | "images" | "files">;

// A message as the one who runs the command writes it.
function messageOf(
  { by = "human", guest, account }: Project,
  { text, images, files }: Words,
): NoteMessage {
  return {
    by,
    text,
    time: Date.now(),
    ...(guest ? { guest: true } : {}),
    ...(account !== undefined && by === "human" ? { from: account } : {}),
    ...(images?.length ? { images } : {}),
    ...(files?.length ? { files } : {}),
  };
}

async function textOf(project: Project, file: string): Promise<string | undefined> {
  const absolute = path.resolve(project.root, file);
  if (path.relative(project.root, absolute).startsWith("..")) {
    throw new Error(`${file} is outside the project`);
  }

  const source = Bun.file(absolute);
  if (!(await source.exists())) return undefined;
  project.follow?.(absolute);

  return source.text();
}

async function load(project: Project): Promise<Book> {
  const folder = stateFolder(project.root);
  await mkdir(folder, { recursive: true });
  // Followed before the read, so that a note written after it is heard. A save
  // replaces the file whole, so it is the folder that tells.
  project.follow?.(folder);

  const file = Bun.file(path.join(folder, "notes.json"));

  return (await file.exists()) ? ((await file.json()) as Book) : { next: 1, notes: [] };
}

async function save(project: Project, book: Book) {
  const file = path.join(stateFolder(project.root), "notes.json");
  await Bun.write(`${file}.new`, JSON.stringify(book));
  await rename(`${file}.new`, file);
}

type Text = { file: string; source: string };

function addressIn(project: Project, at: string, { file, source }: Text): string | undefined {
  try {
    const place = locate(project, at, source);

    return addressesIn(project, file, source)(offsetOf(source, place));
  } catch {
    return undefined;
  }
}

// The element as the caller names it now. One that is gone, or in a file that
// does not parse, keeps its id, so an undo finds it again.
async function placed(
  project: Project,
  { at, index }: Stored["elements"][number],
): Promise<NoteElement> {
  const file = fileOf(at);
  const source = await textOf(project, file);
  const now = source === undefined ? undefined : addressIn(project, at, { file, source });

  return now === undefined ? { at, index, lost: true } : { at: now, index };
}

async function shown(project: Project, note: Stored): Promise<NoteData> {
  const { turn, agent = null, pictures: drawn, ...kept } = note;
  const pictures = drawn?.after ? { before: drawn.before, after: drawn.after } : null;
  const rest = { ...kept, agent, pictures };
  const changed = turn?.files.length ? { files: turn.files, undone: turn.undone } : null;

  const elements: NoteElement[] = [];
  for (const element of note.elements) elements.push(await placed(project, element));

  return { ...rest, elements, changed };
}

// The notes on a project's elements, oldest first, each element where it is
// now.
export async function listNotes(project: Project): Promise<NoteData[]> {
  const book = await load(project);

  const notes: NoteData[] = [];
  for (const note of book.notes) notes.push(await shown(project, note));

  return notes;
}

function noteOf(book: Book, id: number): Stored {
  const note = book.notes.find((one) => one.id === id);
  if (!note) throw new Error(`there is no note ${id}`);

  return note;
}

// Reads one note and saves nothing, so it can run beside other commands.
export async function readNote(project: Project, id: number): Promise<NoteData> {
  const book = await load(project);

  return shown(project, noteOf(book, id));
}

// The images and files that the messages of every note name.
export async function attachedNames(project: Project): Promise<Set<string>> {
  const { notes } = await load(project);
  const messages = notes.flatMap(({ thread }) => thread);

  return new Set(messages.flatMap(({ images = [], files = [] }) => [...images, ...files]));
}

export async function addNote(
  project: Project,
  elements: NoteElement[],
  words: Words,
  rest: Pick<NoteData, "page" | "place" | "versions" | "area">,
): Promise<NoteData> {
  const book = await load(project);

  const kept: Stored["elements"] = [];
  for (const { at, index } of elements) {
    const source = await textOf(project, fileOf(at));
    if (source === undefined) throw new Error(`${fileOf(at)} does not exist`);

    kept.push({ at: idOf(project, at, source), index });
  }

  const note: Stored = {
    id: book.next++,
    state: "open",
    elements: kept,
    ...rest,
    thread: [messageOf(project, words)],
  };
  book.notes.push(note);
  await save(project, book);

  return shown(project, note);
}

// Changes one note, and returns it as it is after. `change` throws to refuse.
async function changeNote(
  project: Project,
  id: number,
  change: (note: Stored, book: Book) => void | Promise<void>,
): Promise<NoteData> {
  const book = await load(project);
  const note = noteOf(book, id);

  await change(note, book);
  const data = await shown(project, note);
  await save(project, book);

  return data;
}

export function takeNote(project: Project, id: number): Promise<NoteData> {
  return changeNote(project, id, async (note) => {
    if (note.state === "resolved") throw new Error("the note is resolved; a reply opens it again");
    if (note.state === "taken") {
      throw new Error("the note is taken; a person's reply opens it again");
    }

    note.state = "taken";
    note.agent = project.agent;
    note.turn = await nextTurn(project, note.turn);
    if (note.pictures?.after) delete note.pictures;
  });
}

// The pictures drawn of a note so far.
export async function picturesOf(project: Project, id: number): Promise<Pictures | undefined> {
  return noteOf(await load(project), id).pictures;
}

export function keepPictures(project: Project, id: number, pictures: Pictures): Promise<NoteData> {
  return changeNote(project, id, (note) => {
    note.pictures = pictures;
  });
}

export function replyTo(project: Project, id: number, words: Words): Promise<NoteData> {
  return changeNote(project, id, (note) => {
    note.thread.push(messageOf(project, words));
    if (project.by === "agent") return;

    note.state = "open";
    delete note.agent;
  });
}

// Opens a taken note with an agent's word last, so that nothing starts on it
// until a person replies.
export function stopNote(project: Project, id: number): Promise<NoteData> {
  return changeNote(project, id, (note) => {
    if (note.state !== "taken") throw new Error(`no agent has note ${id}`);

    note.thread.push(messageOf({ ...project, by: "agent", guest: false }, { text: "Stopped." }));
    note.state = "open";
    delete note.agent;
  });
}

export function resolveNote(project: Project, id: number, text?: string): Promise<NoteData> {
  return changeNote(project, id, async (note, book) => {
    if (text) note.thread.push(messageOf(project, { text }));
    note.state = "resolved";
    await settle(project, book, note);
    delete note.agent;
    if (note.turn) note.turn.closed = true;
    project.holds?.resolved(id);
  });
}

// Counts what an agent did on a note once its run ends, whether or not it
// resolved the note.
export function endRun(project: Project, id: number): Promise<NoteData> {
  return changeNote(project, id, (note, book) => settle(project, book, note));
}

// The words that asked for the work, in one line of a list.
const askedIn = ({ id, thread }: Stored) =>
  clipped(thread.findLast(({ by, text }) => by === "human" && text)?.text ?? `Note ${id}`);

const aboutWork = (project: Project, note: Stored): About => ({
  title: askedIn(note),
  agent: project.agent ?? note.agent,
});

async function settle(project: Project, book: Book, note: Stored) {
  if (!isRunning(note.turn)) return;

  const others = project.holds?.filesOfOthers(note.id) ?? [];
  note.turn = await endTurn(project, note.turn, others, aboutWork(project, note));
  // An agent that took several notes at once does them one after another, so
  // the work on the next one starts here.
  if (note.turn.after !== undefined) await restartOthers(project, book, note.turn.after);
}

// Starts the turns that run over from a tree, so that what others did up to it
// is not counted as theirs.
async function restartOthers(project: Project, { notes }: Book, from: string) {
  for (const { id, turn } of notes) {
    if (!isRunning(turn)) continue;
    await restartTurn(project, turn, from, project.holds?.filesOf(id) ?? []);
  }
}

// Takes back what the agent changed for a note, or puts it back after that.
// `left` names the files that changed since and stay as they are.
export async function flipNote(
  project: Project,
  id: number,
  undone: boolean,
): Promise<{ note: NoteData; changed: string[]; left: string[] }> {
  let flipped = { changed: [] as string[], left: [] as string[] };

  const note = await changeNote(project, id, async (noted, { notes }) => {
    const { turn } = noted;
    if (!turn?.files.length) throw new Error(`note ${id} has no changes to undo`);
    if (turn.undone === undone) {
      throw new Error(`the changes of note ${id} are ${undone ? "already undone" : "in place"}`);
    }

    const title = `${undone ? "Undo" : "Redo"} “${askedIn(noted)}”`;
    flipped = await flipTurn(project, turn, { title });
    turn.undone = undone;

    const now = undone ? turn.before : turn.after!;
    for (const { turn: other } of notes) {
      if (isRunning(other)) await passTurn(project, other, now, flipped.changed);
    }
  });

  return { note, ...flipped };
}
