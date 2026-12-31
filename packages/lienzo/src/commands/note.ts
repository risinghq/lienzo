import {
  addNote,
  flipNote,
  listNotes,
  readNote,
  replyTo,
  resolveNote,
  stopNote,
  takeNote,
  type Words,
} from "../project/notes.ts";
import type { Project } from "../project/project.ts";
import {
  MOST_ATTACHED,
  shownOn,
  type ElementData,
  type Nearby,
  type NoteArea,
  type NoteData,
  type NoteElement,
  type NotePage,
  type NotePlace,
  type Result,
  type StyleData,
  type TakenData,
} from "../protocol.ts";
import { fileIn } from "../media/files.ts";
import { isKept } from "../media/images.ts";
import { urlOf } from "../media/pictures.ts";
import { screenshot, versionShots } from "../media/screenshot.ts";
import { asked } from "./canvas.ts";
import { need, type Command, type Params } from "./command.ts";
import { elementGet } from "./element.ts";
import { nearbyOf } from "./nearby.ts";
import { styleGet } from "./style.ts";
import { refusalOf } from "./variation.ts";

// The variation that holds the versions a note asked for.
const variationOf = (id: number) => `note-${id}`;

export const ID = "the note's number, as note.list gives it";

export function idOf(params: Params): number {
  const id = Number(need(params, "id"));
  if (!Number.isInteger(id)) throw new Error(`"${params.id}" is not a note's number`);

  return id;
}

function textOf(params: Params): string {
  const text = need(params, "text").trim();
  if (!text) throw new Error("the text is empty");

  return text;
}

function namesIn(params: Params, kind: "images" | "files"): string[] {
  const names: unknown = JSON.parse(params[kind] ?? "[]");
  if (!Array.isArray(names)) throw new Error(`${kind} is a JSON array of names`);

  return names.map(String);
}

async function wordsOf(project: Project, params: Params): Promise<Words> {
  const images = namesIn(params, "images");
  const files = namesIn(params, "files");
  if (images.length + files.length > MOST_ATTACHED) {
    throw new Error(`a message takes up to ${MOST_ATTACHED} images and files`);
  }

  for (const name of images) {
    if (!(await isKept(project, name))) throw new Error(`there is no image "${name}"`);
  }
  for (const name of files) {
    if (!(await fileIn(project, name))) throw new Error(`there is no file "${name}"`);
  }

  return { text: textOf(params), images, files };
}

const ATTACHED = {
  images: `a JSON array of names of images added on the canvas; a message takes up to ${MOST_ATTACHED} images and files`,
  files: "a JSON array of names of files added on the canvas",
};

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

const PLACES: NotePlace[] = ["before", "after", "inside"];

function placeOf({ place }: Params): NotePlace | undefined {
  if (place === undefined) return undefined;
  const known = PLACES.find((one) => one === place);
  if (!known) throw new Error(`place is ${PLACES.join(", ")}, not "${place}"`);

  return known;
}

function versionsOf({ versions }: Params): number | undefined {
  if (versions === undefined) return undefined;
  if (!/^[1-3]$/.test(versions)) throw new Error(`versions is 1, 2 or 3, not "${versions}"`);

  return Number(versions);
}

const AREA = 'area is { "x", "y", "width", "height" } in px, with page and its size';

function areaOf({ area, page }: Params): NoteArea | undefined {
  if (area === undefined) return undefined;

  const { x, y, width, height } = (JSON.parse(area) ?? {}) as Partial<NoteArea>;
  const isBox = [x, y, width, height].every(Number.isFinite) && width! > 0 && height! > 0;
  if (!isBox || page === undefined) throw new Error(AREA);

  return {
    x: Math.round(x!),
    y: Math.round(y!),
    width: Math.round(width!),
    height: Math.round(height!),
  };
}

// What the note asks for beyond its text. One version of something new leaves
// nothing to choose, so it is a plain note.
function wishOf(
  params: Params,
  elements: NoteElement[],
): Pick<NoteData, "place" | "versions" | "area"> {
  const place = placeOf(params);
  const versions = versionsOf(params);
  const area = areaOf(params);
  if ((place || versions) && (elements.length > 1 || area)) {
    throw new Error("place and versions take a note on one element, and no area");
  }

  return {
    ...(area && { area }),
    ...(place && { place }),
    ...(versions && !(place && versions === 1) && { versions }),
  };
}

const WHERE = { before: "right before", after: "right after", inside: "as the last child of" };

// What an area is, for an agent that reads only its numbers.
function areaSaid({ x, y, width, height }: NoteArea, { page, elements }: NoteData): string {
  const [holder, ...covered] = elements;
  const covers =
    covered.length > 0
      ? "It covers the other elements."
      : "It covers no element of its own, so it can be an empty space.";

  return `The note is about an area of the page that the person drew, ${width} by ${height} px, and not about a whole element. The area starts ${x} px from the left and ${y} px from the top of the first element, ${holder!.at}, on a page ${page!.width} px wide. ${covers} Call note.screenshot before you change anything: it outlines the area.`;
}

// How to write what the note asks for, so that every agent does it the same way.
function howOf(note: NoteData): string | null {
  const { id, place, versions, area } = note;
  if (area) return areaSaid(area, note);

  const where = place && `${WHERE[place]} the element, and leave the element itself as it is`;
  if (!versions) return where ? `Write something new ${where}.` : null;

  const count = `${versions} ${versions === 1 ? "version" : "versions"}`;
  const what = where
    ? `Write ${count} of something new ${where}. None of them is "original": hide all but the first.`
    : `Write ${count} of the element beside it, and keep the element as the original.`;

  return `${what} Mark them the way variation.open says, with "${variationOf(id)}" as the variation's name. Make each a different idea, in layout or in content, and not a different shade of one. Each must fit where it stands: before you write one that is wider or taller than what is there now, check that the elements around it leave the room. The canvas shows one version at a time and hides the others itself, so write no CSS for \`hidden\`. Look at all you wrote with one call of note.screenshot, with their names in \`versions\`. Do not call variation.open: note.resolve opens them on the canvas. When they are in the source already, change them as the last message says.`;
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
    place:
      '"before", "after" or "inside", for a note that asks for something new there and not for a change to the element',
    versions: "from 1 to 3: how many versions to write, for a person to choose one",
    area: 'for a note on a part of the page, a JSON { "x", "y", "width", "height" } in px from the top left corner of the first element, which holds it; the other elements are what it covers; needs page',
    ...ATTACHED,
  },

  async run(project, params): Promise<Result> {
    const elements = elementsOf(need(params, "elements"));
    const rest = { page: pageOf(params), ...wishOf(params, elements) };
    const data = await addNote(project, elements, await wordsOf(project, params), rest);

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

// A file that does not parse still leaves a note an agent can do.
const NOTHING_NEAR: Nearby = { source: [], rules: [], uses: [], tokens: {} };

export const noteTake: Command = {
  name: "note.take",
  does: "Takes a note to work on it, so nobody else does, and reads each of its elements: its tag, classes, text and style. data.nearby holds the source around them, the CSS rules of those lines, where else their classes are used, and the project's tokens. The images of its thread come with the answer, and its files are saved on this machine, where the answer says. To use one on a page, call note.copy. When the note asks for something new or for versions, or is on an area of the page, data.how says more. Call note.screenshot to see them. When the work is done, call note.resolve; to ask something, call note.reply.",
  params: { id: ID },

  async run(project, params): Promise<Result> {
    const note = await takeNote(project, idOf(params));
    const places = note.elements.filter(({ lost }) => !lost).map(({ at }) => at);
    const data: TakenData = {
      ...note,
      how: howOf(note),
      details: await detailsOf(project, note),
      nearby: await nearbyOf(project, places).catch(() => NOTHING_NEAR),
    };

    return { ok: true, changed: [], data };
  },
};

export const noteReply: Command = {
  name: "note.reply",
  does: "Adds a message to a note's thread. A person's reply opens the note again; an agent's leaves its state as it is, to ask something or to report.",
  params: { id: ID, text: "the message" },
  optional: ATTACHED,

  async run(project, params): Promise<Result> {
    const data = await replyTo(project, idOf(params), await wordsOf(project, params));

    return { ok: true, changed: [], data };
  },
};

export const noteResolve: Command = {
  name: "note.resolve",
  does: "Marks a note as done. When the note asked an agent for versions, the open canvas shows them side by side.",
  params: { id: ID },
  optional: { text: "a last message, such as what changed" },

  async run(project, params): Promise<Result> {
    const data = await resolveNote(project, idOf(params), params.text?.trim());
    // Not awaited: the canvas can need a command that waits behind this one. A
    // canvas opened later finds the versions in the page.
    if (data.versions && project.by === "agent") {
      void asked(project, "variation", variationOf(data.id));
    }

    return { ok: true, changed: [], data };
  },
};

export const noteStop: Command = {
  name: "note.stop",
  does: "Stops the agent that lienzo started on a note. What it changed stays, and a person's reply starts it again.",
  params: { id: ID },

  async run(project, params): Promise<Result> {
    const data = await stopNote(project, idOf(params));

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
  does: "Draws the page a note was left on in headless Chrome, scrolled to the note's elements or its area and with an outline around them, and writes a PNG; returns its path in data.files. With versions, draws a PNG of each of those written for the note, in that order and with no outline.",
  params: { id: ID },
  optional: {
    versions:
      "the names of the versions to draw, as data-lienzo-version has them, separated by commas",
  },
  beside: true,

  async run(project, params): Promise<Result> {
    // The page marks its elements with their ids.
    const note = await readNote({ ...project, ids: true }, idOf(params));
    const { id, page, area } = note;
    if (!page) return { ok: false, reason: `note ${id} does not name its page` };

    const versions = params.versions?.split(",").map((name) => name.trim());
    const reason = versions?.map(refusalOf).find((refusal) => refusal !== null);
    if (reason) return { ok: false, reason };

    const { width, height } = page;
    const frame = { id: `note-${id}`, url: urlOf(project, page), width, height };
    const variation = variationOf(id);
    // An outline would cover the edges of the version it is there to judge.
    const files = versions
      ? await versionShots(
          frame,
          versions.map((version) => ({ variation, version })),
        )
      : [await screenshot(frame, { refs: shownOn(note), area })];

    return { ok: true, changed: [], data: { files } };
  },
};
