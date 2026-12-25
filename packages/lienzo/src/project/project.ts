import path from "node:path";
import type { Moved, Question, Result } from "../protocol.ts";
import type { ClassAttribute } from "../source/language.ts";
import type { Holds } from "./holds.ts";

// An edit a command made, kept so it can be undone. A structure edit keeps the
// element selected before it and the one selected after it, so undo and redo
// select them again.
export type Change = {
  file: string;
  before: string;
  after: string;
  at?: { before: string; after: string | null };

  // Whether the edit created the file. `before` is then empty.
  created?: boolean;

  // Whether the texts hold one character per byte, for a file that was copied
  // in and may not be text.
  bytes?: boolean;
};

// Who made an edit: a person at the canvas, or an agent through MCP.
export type Actor = "human" | "agent";

// One edit still in effect, oldest first.
export type Edit = { file: string; by: Actor };

// A file a dev server's commands wrote: its text before lienzo's first write
// since the last commit, and the text lienzo wrote last, none for a file whose
// making it undid. `created` until a commit takes a file lienzo made.
export type Written = {
  file: string;
  base: string;
  wrote?: string;
  created?: boolean;
  bytes?: boolean;
};

// A file's text before some work and after it, none where the file is not there.
export type Worked = { file: string; before?: string; after?: string };

// What one dev server wrote, which only it knows.
export type Session = {
  written(): Written[];

  // The edits not undone, and who made each.
  edits(): Edit[];

  // The files a commit took, whose text is now the base.
  committed(files: string[]): void;

  // The files a person's edits wrote since a time in ms, undone or not.
  byPeople(since: number): string[];

  // The work on a note changed these files, by commands or without them.
  worked(steps: Worked[]): void;

  // An agent's work since a time was taken out of these files, or put back,
  // without a command.
  restored(steps: Worked[], since: number): void;
};

export type Project = {
  root: string;
  name: string;
  classAttribute: ClassAttribute;

  // Whether class names are Tailwind utilities, which override each other.
  tailwind: boolean;

  // Who runs the command, a person when absent.
  by?: Actor;

  // The name of the agent that runs it.
  agent?: string;

  // Whether the command came through a share, from someone other than the
  // developer.
  guest?: boolean;

  // Called with what one edit wrote, one change per file. Undo takes them back
  // together. `moved` is where the edit left the elements its caller follows.
  record?: (changes: Change[], moved?: Moved[]) => void;

  // Called with the files a command is about to write. It throws when the agent
  // of another note holds one. Present only for an agent started on a note.
  claim?: (files: string[]) => void;

  // The files each note's agent holds. Absent outside a dev server.
  holds?: Holds;

  // Text a command wrote that is not on disk yet. A read sees it, a write
  // replaces it. Present only inside `stage`.
  staged?: Map<string, string>;

  // Called with the absolute path of each file a command reads, so the canvas
  // hears when it changes. Absent outside a dev server.
  follow?: (file: string) => void;

  // Asks the open canvas what only it knows. Absent outside a dev server.
  ask?: (name: Question["name"], about?: string) => Promise<Result>;

  // Absent outside a dev server.
  session?: Session;

  // The origin that served the request, ending in "/". Absent outside a dev
  // server.
  site?: string;
};

type Manifest = {
  name?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

async function manifestOf(root: string): Promise<Manifest> {
  const file = Bun.file(path.join(root, "package.json"));

  return (await file.exists()) ? ((await file.json()) as Manifest) : {};
}

function needsOf(manifest: Manifest): Record<string, string> {
  return { ...manifest.dependencies, ...manifest.devDependencies };
}

// A workspace declares shared tools in a manifest above the project.
export async function declaredAbove(root: string, dependency: string): Promise<boolean> {
  if (dependency in needsOf(await manifestOf(root))) return true;

  const parent = path.dirname(root);

  return parent === root ? false : declaredAbove(parent, dependency);
}

export async function loadProject(root: string, attribute?: ClassAttribute): Promise<Project> {
  const absolute = path.resolve(root);
  const manifest = await manifestOf(absolute);
  const needs = needsOf(manifest);

  return {
    root: absolute,
    name: typeof manifest.name === "string" ? manifest.name : path.basename(absolute),
    // The attribute of JSX, since the other languages fix their own: Solid and
    // Vue write `class`, React writes `className`.
    classAttribute:
      attribute ??
      ("solid-js" in needs || "vue" in needs || "nuxt" in needs ? "class" : "className"),
    tailwind: await declaredAbove(absolute, "tailwindcss"),
  };
}
