import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

// How long something stays that was added to a message and that no note names.
// Its note may still be a draft.
const DRAFT_MS = 24 * 60 * 60 * 1000;

// Deletes the old files of a folder that `isLoose` says no note names.
export async function dropDrafts(folder: string, isLoose: (name: string) => boolean) {
  for (const name of (await readdir(folder)).filter(isLoose)) {
    const file = path.join(folder, name);
    if (Date.now() - (await stat(file)).mtimeMs > DRAFT_MS) await rm(file);
  }
}
