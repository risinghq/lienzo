import { createHash } from "node:crypto";
import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import type { NoteData, NoteElement, NotePage } from "../protocol.ts";
import { parseLocation } from "../source/location.ts";
import { placeIn } from "./anchor.ts";
import type { Project } from "./project.ts";
import { stateFolder } from "./state.ts";

// An element as a note keeps it: its location in the text whose digest is
// `source`, the last one that held it.
type Anchor = { at: string; index: number; source: string };
type Stored = Omit<NoteData, "elements"> & { elements: Anchor[] };
type Book = { next: number; notes: Stored[]; sources: Record<string, string> };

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
  // What a resolved note was about can be gone, and nothing acts on it.
  if (note.state === "resolved") {
    return { ...note, elements: note.elements.map(({ at, index }) => ({ at, index })) };
  }

  const elements: NoteElement[] = [];
  for (const anchor of note.elements) elements.push(await placed(project, book, anchor));

  return { ...note, elements };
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

export async function addNote(
  project: Project,
  elements: NoteElement[],
  text: string,
  page: NotePage | null,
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
    page,
    thread: [{ by: project.by ?? "human", text, time: Date.now() }],
  };
  book.notes.push(note);
  await save(project, book);

  return shown(project, book, note);
}

// Changes one note, and returns it as it is after. `change` throws to refuse.
export async function changeNote(
  project: Project,
  id: number,
  change: (note: Pick<Stored, "state" | "thread">) => void,
): Promise<NoteData> {
  const book = await load(project);
  const note = noteOf(book, id);

  change(note);
  const data = await shown(project, book, note);
  await save(project, book);

  return data;
}
