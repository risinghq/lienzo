// What the page around a playground can ask of it, as `window.playground`.
import path from "path-browserify";
import { structuredPatch } from "diff";
import type { Result } from "../../../packages/lienzo/src/protocol.ts";
import { follow } from "./server/build.ts";
import { has, keepDisk, readText, watch } from "./server/files.ts";
import { projectFiles, ROOT } from "./server/project.ts";
import { call, locate } from "./server/server.ts";
import { playRun } from "./notes.ts";
import { shareWheel } from "./wheel.ts";

export type { Result };

export type Playground = {
  follow: typeof follow;
  shareWheel: typeof shareWheel;

  // Runs a command of lienzo.
  run: (name: string, params: Record<string, string>) => Promise<Result>;

  // Where the element starts whose first line holds the text.
  locate: (file: string, text: string) => string;

  // A file of the project as it is now.
  read: (file: string) => string;

  // How many lines differ from the project's start.
  changedLines: () => number;

  // Hears each write to the project.
  onWrite: (heard: () => void) => void;

  // Puts the project and its notes back as they started.
  reset: () => void;

  // Plays an agent's work on the first note, and says each thing it does.
  playRun: typeof playRun;
};

function read(file: string): string {
  const whole = path.join(ROOT, file);

  return has(whole) ? readText(whole) : "";
}

const sourcesNow = () => new Map(projectFiles().map((file) => [file, read(file)]));

// A line written over another is one line.
function linesBetween(before: string, after: string): number {
  if (before === after) return 0;
  const { hunks } = structuredPatch("", "", before, after, "", "", { context: 0 });

  return hunks.reduce((sum, { oldLines, newLines }) => sum + Math.max(oldLines, newLines), 0);
}

// A scene may change the project before anyone sees it.
let startedWith = new Map<string, string>();
let putBack = () => {};

const playground: Playground = {
  follow,
  shareWheel,
  run: (name, params) => call({ name, params }),
  locate,
  read,
  changedLines: () =>
    [...sourcesNow()].reduce(
      (sum, [file, after]) => sum + linesBetween(startedWith.get(file) ?? "", after),
      0,
    ),
  onWrite: (heard) =>
    watch((file) => {
      if (file.startsWith(`${ROOT}/`)) queueMicrotask(heard);
    }),
  reset: () => putBack(),
  playRun,
};

export const READY = "playground";

// The page around may look before this runs or after it.
export function announce() {
  startedWith = sourcesNow();
  putBack = keepDisk();
  Object.assign(window, { playground });
  window.frameElement?.dispatchEvent(new CustomEvent(READY, { detail: playground }));
}
