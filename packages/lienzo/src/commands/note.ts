import {
  addNote,
  flipNote,
  listNotes,
  readNote,
  replyTo,
  resolveNote,
  takeNote,
} from "../project/notes.ts";
import type { Project } from "../project/project.ts";
import type {
  ElementData,
  NoteData,
  NoteElement,
  NotePage,
  Result,
  StyleData,
  TakenData,
} from "../protocol.ts";
import { screenshot } from "../serve/screenshot.ts";
import { need, type Command, type Params } from "./command.ts";
import { elementGet } from "./element.ts";
import { styleGet } from "./style.ts";

const ID = "the note's number, as note.list gives it";

function idOf(params: Params): number {
  const id = Number(need(params, "id"));
  if (!Number.isInteger(id)) throw new Error(`"${params.id}" is not a note's number`);

  return id;
}

function textOf(params: Params): string {
  const text = need(params, "text").trim();
  if (!text) throw new Error("the text is empty");

  return text;
}

function elementsOf(text: string): NoteElement[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("elements is a JSON array of { at, index }");
  }

  return parsed.map((element: { at?: unknown; index?: unknown } | null) => {
    const index = element?.index ?? 0;
    if (typeof element?.at !== "string" || !Number.isInteger(index)) {
      throw new Error("elements is a JSON array of { at, index }");
    }

    return { at: element.at, index: index as number };
  });
}

function sizeOf(params: Params, name: "width" | "height"): number {
  const size = Number(need(params, name));
  if (!(size > 0 && size <= 10_000)) throw new Error(`"${params[name]}" is not a ${name} in px`);

  return Math.round(size);
}

function pageOf(params: Params): NotePage | null {
  const page = params.page;
  if (page === undefined) return null;
  if (!page.startsWith("/")) throw new Error(`"${page}" is not a page path; it starts with /`);

  return { path: page, width: sizeOf(params, "width"), height: sizeOf(params, "height") };
}

export const noteAdd: Command = {
  name: "note.add",
  does: "Leaves a note on one or more elements, for an agent or a person to act on. Give the page and its size so that note.screenshot can draw it.",
  params: {
    elements:
      'a JSON array of { "at", "index" }: each element\'s location, and which of the nodes it draws, 0 when absent',
    text: "what the note asks for",
  },
  optional: {
    page: "the path of the page the elements were seen on, such as /pricing; needs width and height",
    width: "the page's width in px",
    height: "the page's height in px",
  },

  async run(project, params): Promise<Result> {
    const elements = elementsOf(need(params, "elements"));
    const data = await addNote(project, elements, textOf(params), pageOf(params));

    return { ok: true, changed: [], data };
  },
};

export const noteList: Command = {
  name: "note.list",
  does: "Lists the notes left on elements and not resolved, oldest first: each one's number, state, elements where they are in the source now, page and thread. Start here when asked to do the notes.",
  params: {},
  optional: { resolved: '"true" to list the resolved ones too' },
  reads: true,

  async run(project, params): Promise<Result> {
    const notes = await listNotes(project);
    const data =
      params.resolved === "true" ? notes : notes.filter(({ state }) => state !== "resolved");

    return { ok: true, changed: [], data };
  },
};

async function detailsOf(project: Project, { elements }: NoteData) {
  const details: TakenData["details"] = [];
  for (const { at, lost } of elements) {
    if (lost) continue;

    const element = await elementGet.run(project, { at }).catch(() => undefined);
    const style = await styleGet.run(project, { at }).catch(() => undefined);
    details.push({
      at,
      element: element?.ok ? (element.data as ElementData) : null,
      style: style?.ok ? (style.data as StyleData) : null,
    });
  }

  return details;
}

export const noteTake: Command = {
  name: "note.take",
  does: "Takes a note to work on it, so nobody else does, and reads each of its elements: its tag, classes, text and style. Call note.screenshot to see them. When the work is done, call note.resolve; to ask something, call note.reply.",
  params: { id: ID },

  async run(project, params): Promise<Result> {
    const note = await takeNote(project, idOf(params));
    const data: TakenData = { ...note, details: await detailsOf(project, note) };

    return { ok: true, changed: [], data };
  },
};

export const noteReply: Command = {
  name: "note.reply",
  does: "Adds a message to a note's thread. A person's reply opens the note again; an agent's leaves its state as it is, to ask something or to report.",
  params: { id: ID, text: "the message" },

  async run(project, params): Promise<Result> {
    const data = await replyTo(project, idOf(params), textOf(params));

    return { ok: true, changed: [], data };
  },
};

export const noteResolve: Command = {
  name: "note.resolve",
  does: "Marks a note as done.",
  params: { id: ID },
  optional: { text: "a last message, such as what changed" },

  async run(project, params): Promise<Result> {
    const data = await resolveNote(project, idOf(params), params.text?.trim());

    return { ok: true, changed: [], data };
  },
};

export const noteUndo: Command = {
  name: "note.undo",
  does: "Takes back what changed in the source between note.take and note.resolve. A file that changed since stays as it is, and data.left names it.",
  params: { id: ID },

  async run(project, params): Promise<Result> {
    const { changed, ...data } = await flipNote(project, idOf(params), true);

    return { ok: true, changed, data };
  },
};

export const noteRedo: Command = {
  name: "note.redo",
  does: "Puts back the changes that note.undo took back. A file that changed since stays as it is, and data.left names it.",
  params: { id: ID },

  async run(project, params): Promise<Result> {
    const { changed, ...data } = await flipNote(project, idOf(params), false);

    return { ok: true, changed, data };
  },
};

export const noteScreenshot: Command = {
  name: "note.screenshot",
  does: "Draws the page a note was left on in headless Chrome, scrolled to the note's elements and with an outline around them, and writes a PNG; returns its path.",
  params: { id: ID },
  beside: true,

  async run(project, params): Promise<Result> {
    if (!project.site) {
      return { ok: false, reason: "no dev server serves the project; run lienzo dev" };
    }

    const { id, page, elements } = await readNote(project, idOf(params));
    if (!page) return { ok: false, reason: `note ${id} does not name its page` };

    const url = new URL(page.path, project.site);
    if (url.origin !== new URL(project.site).origin) {
      return { ok: false, reason: `${page.path} is not a page of the project` };
    }

    const { width, height } = page;
    const marked = elements.filter(({ lost }) => !lost);
    const file = await screenshot({ id: `note-${id}`, url: url.href, width, height }, marked);

    return { ok: true, changed: [], data: { file } };
  },
};
