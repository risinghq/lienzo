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

export type Line = { file: string; number: number; kind: "old" | "new"; text: string };

export type Ran = { result: Result; lines: Line[] };

export type Playground = {
  follow: typeof follow;
  shareWheel: typeof shareWheel;

  // Runs a command of lienzo and says which lines it changed.
  run: (name: string, params: Record<string, string>) => Promise<Ran>;

  // Where the element starts whose first line holds the text.
  locate: (file: string, text: string) => string;

  // The lines that differ from the project's start.
  changes: () => Line[];

  // Hears each write to the project.
  onWrite: (heard: () => void) => void;

  // Puts the project and its notes back as they started.
  reset: () => void;

  // Plays an agent's work on the first note, and says each thing it does.
  playRun: typeof playRun;
};

type Sources = Map<string, string>;

const textOf = (file: string) => {
  const whole = path.join(ROOT, file);

  return has(whole) ? readText(whole) : "";
};

const sourcesNow = (): Sources => new Map(projectFiles().map((file) => [file, textOf(file)]));

function linesIn(file: string, before: string, after: string): Line[] {
  if (before === after) return [];
  const { hunks } = structuredPatch(file, file, before, after, "", "", { context: 0 });

  return hunks.flatMap(({ oldStart, newStart, lines }) => {
    let old = oldStart;
    let now = newStart;

    return lines
      .filter((line) => /^[-+]/.test(line))
      .map((line): Line => {
        const text = line.slice(1);

        return line.startsWith("-")
          ? { file, number: old++, kind: "old", text }
          : { file, number: now++, kind: "new", text };
      });
  });
}

const linesSince = (before: Sources): Line[] =>
  [...sourcesNow()].flatMap(([file, after]) => linesIn(file, before.get(file) ?? "", after));

let running: Promise<unknown> = Promise.resolve();

// One at a time, so that no command is told the lines of another.
function run(name: string, params: Record<string, string>): Promise<Ran> {
  const ran = running.then(async () => {
    const before = sourcesNow();
    const result = await call({ name, params });

    return { result, lines: linesSince(before) };
  });
  running = ran.catch(() => {});

  return ran;
}

// A scene may change the project before anyone sees it.
let startedWith: Sources = new Map();
let putBack = () => {};

const playground: Playground = {
  follow,
  shareWheel,
  run,
  locate,
  changes: () => linesSince(startedWith),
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
