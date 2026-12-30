import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { keepPictures, picturesOf, readNote } from "../project/notes.ts";
import type { Project } from "../project/project.ts";
import { stateFolder } from "../project/state.ts";
import { shownOn, type NotePage } from "../protocol.ts";
import { openAhead } from "./chrome.ts";
import { picture, screenshot, viewOf } from "./screenshot.ts";

// What lienzo drew of a note, or an image that a person attached to one.
const NAME = /^(note-\d+-(before|after)-\d+\.png|image-[0-9a-f]{32}\.(png|jpg|gif|webp))$/;

export const picturesFolder = (project: Project) =>
  path.join(stateFolder(project.root), "pictures");

export function urlOf({ site }: Project, page: NotePage): string {
  if (!site) throw new Error("no dev server serves the project; run lienzo dev");

  const url = new URL(page.path, site);
  if (url.origin !== new URL(site).origin) {
    throw new Error(`${page.path} is not a page of the project`);
  }

  return url.href;
}

// The file of a picture a note names, or undefined for any other name.
export async function pictureFile(project: Project, name: string): Promise<string | undefined> {
  const file = path.join(picturesFolder(project), name);

  return NAME.test(name) && (await Bun.file(file).exists()) ? file : undefined;
}

// Opens the page of a note that someone is writing, ahead of the drawing that
// goes with its agent's prompt.
export function expectNote(project: Project, page: NotePage) {
  openAhead(viewOf({ ...page, url: urlOf(project, page) }));
}

// Draws how a note's elements look now, before or after the work on it, and
// returns the file. Undefined when there is nothing to draw, such as for a note
// that names no page.
// `queue` holds up the commands that write notes while this one does.
export async function drawNote(
  project: Project,
  id: number,
  when: "before" | "after",
  queue: <T>(task: () => Promise<T>) => Promise<T>,
): Promise<string | undefined> {
  // The page marks its elements with their ids.
  const note = await readNote({ ...project, ids: true }, id);
  const { page, area, place, versions } = note;
  if (!page) return undefined;

  const url = urlOf(project, page);
  const { width, height } = page;
  const mayBeAhead = when === "before";
  const marked = { refs: shownOn(note), area };
  // Its versions open in frames, so only its agent needs a picture.
  if (versions) {
    if (when === "after") return undefined;
    return screenshot({ id: `note-${id}`, url, width, height, mayBeAhead }, marked);
  }

  const folder = picturesFolder(project);
  const drawn = await picturesOf(project, id);
  if (when === "before" && drawn) return path.join(folder, drawn.before);
  if (when === "after" && !drawn) return undefined;

  const name = `note-${id}-${when}-${Date.now()}.png`;
  const file = path.join(folder, name);
  await mkdir(folder, { recursive: true });
  const region = await picture({
    url,
    width,
    height,
    file,
    marked,
    mayBeAhead,
    parent: place === "before" || place === "after",
    last: drawn?.region,
  });
  if (!region) return undefined;

  const kept = drawn ? { ...drawn, after: name } : { before: name, region };
  await queue(() => keepPictures(project, id, kept));
  for (const old of await readdir(folder)) {
    const isOld = old.startsWith(`note-${id}-`) && old !== kept.before && old !== name;
    if (isOld) await rm(path.join(folder, old));
  }

  return file;
}
