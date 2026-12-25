import { createHash } from "node:crypto";
import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import type { NoteData, NoteElement, NoteMessage } from "../protocol.ts";
import type { Region } from "../serve/screenshot.ts";
import { parseLocation } from "../source/location.ts";
import { placeIn } from "./anchor.ts";
import type { Project } from "./project.ts";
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

// An element as a note keeps it: its location in the text whose digest is
// `source`, the last one that held it.
type Anchor = { at: string; index: number; source: string };
type Pictures = { before: string; region: Region; after?: string };
type Stored = Omit<NoteData, "elements" | "changed" | "agent" | "pictures"> & {
  elements: Anchor[];
  agent?: string;
  turn?: Turn;
  pictures?: Pictures;
};
type Book = { next: number; notes: Stored[]; sources: Record<string, string> };

export type Words = Pick<NoteMessage, "text" | "images" | "files">;

// A message as the one who runs the command writes it.
function messageOf({ by = "human", guest }: Project, { text, images, files }: Words): NoteMessage {
  return {
    by,
    text,
    time: Date.now(),
    ...(guest ? { guest: true } : {}),
    ...(images?.length ? { images } : {}),
    ...(files?.length ? { files } : {}),
  };
}

const digest = (text: string) => createHash("sha256").update(text).digest("hex");

async function textOf(project: Project, at: string): Promise<string | undefined> {
  const { file } = parseLocation(at);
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

  return (await file.exists())
    ? ((await file.json()) as Book)
    : { next: 1, notes: [], sources: {} };
}

async function save(project: Project, book: Book) {
  const used = new Set(book.notes.flatMap(({ elements }) => elements.map(({ source }) => source)));
  const sources = Object.fromEntries(Object.entries(book.sources).filter(([key]) => used.has(key)));

  const file = path.join(stateFolder(project.root), "notes.json");
  await Bun.write(`${file}.new`, JSON.stringify({ ...book, sources }));
  await rename(`${file}.new`, file);
}

// The element where it is now. Its anchor moves along while its tag is found,
// and stays while it is not, so an undo finds it again.
async function placed(project: Project, book: Book, anchor: Anchor): Promise<NoteElement> {
  const now = await textOf(project, anchor.at);
  const at = now === undefined ? null : placeIn(book.sources[anchor.source]!, now, anchor.at);
  if (now === undefined || at === null) {
    return { at: anchor.at, index: anchor.index, lost: true };
  }

  anchor.at = at;
  anchor.source = digest(now);
  book.sources[anchor.source] = now;

  return { at, index: anchor.index };
}

async function shown(project: Project, book: Book, note: Stored): Promise<NoteData> {
  const { turn, agent = null, pictures: drawn, ...kept } = note;
  const pictures = drawn?.after ? { before: drawn.before, after: drawn.after } : null;
  const rest = { ...kept, agent, pictures };
  const changed = turn?.files.length ? { files: turn.files, undone: turn.undone } : null;

  // What a resolved note was about can be gone, and nothing acts on it.
  if (note.state === "resolved") {
    return {
      ...rest,
      elements: note.elements.map(({ at, index }) => ({ at, index })),
      changed,
    };
  }

  const elements: NoteElement[] = [];
  for (const anchor of note.elements) elements.push(await placed(project, book, anchor));

  return { ...rest, elements, changed };
}

// The notes on a project's elements, oldest first, each element where it is
// now.
export async function listNotes(project: Project): Promise<NoteData[]> {
  const book = await load(project);
  const before = JSON.stringify(book.notes);

  const notes: NoteData[] = [];
  for (const note of book.notes) notes.push(await shown(project, book, note));
  if (JSON.stringify(book.notes) !== before) await save(project, book);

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

  return shown(project, book, noteOf(book, id));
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

  const anchors: Anchor[] = [];
  for (const { at, index } of elements) {
    const now = await textOf(project, at);
    if (now === undefined) throw new Error(`${parseLocation(at).file} does not exist`);

    const source = digest(now);
    book.sources[source] = now;
    anchors.push({ at, index, source });
  }

  const note: Stored = {
    id: book.next++,
    state: "open",
    elements: anchors,
    ...rest,
    thread: [messageOf(project, words)],
  };
  book.notes.push(note);
  await save(project, book);

  return shown(project, book, note);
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
  const data = await shown(project, book, note);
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
    // Its elements are not followed from here on, so this is their last place.
    for (const anchor of note.elements) await placed(project, book, anchor);
    note.state = "resolved";
    delete note.agent;
    await settle(project, book, note);
    if (note.turn) note.turn.closed = true;
    project.holds?.resolved(id);
  });
}

// Counts what an agent did on a note once its run ends, whether or not it
// resolved the note.
export function endRun(project: Project, id: number): Promise<NoteData> {
  return changeNote(project, id, (note, book) => settle(project, book, note));
}

async function settle(project: Project, book: Book, note: Stored) {
  if (!isRunning(note.turn)) return;

  note.turn = await endTurn(project, note.turn, project.holds?.filesOfOthers(note.id) ?? []);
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

  const note = await changeNote(project, id, async ({ turn }, { notes }) => {
    if (!turn?.files.length) throw new Error(`note ${id} has no changes to undo`);
    if (turn.undone === undone) {
      throw new Error(`the changes of note ${id} are ${undone ? "already undone" : "in place"}`);
    }

    flipped = await flipTurn(project, turn);
    turn.undone = undone;

    const now = undone ? turn.before : turn.after!;
    for (const { turn: other } of notes) {
      if (isRunning(other)) await passTurn(project, other, now, flipped.changed);
    }
  });

  return { note, ...flipped };
}
