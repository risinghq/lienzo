import path from "node:path";
import type { PageView, Problem, Question, Result, StepData } from "../protocol.ts";
import { languageOf, type ClassAttribute } from "../source/language.ts";
import type { Holds } from "./holds.ts";
import { identity, type Identity } from "./identity.ts";
import type { Ledger } from "./ledger.ts";
import { shelfIn, shelfOf } from "./shelf.ts";

// An edit a command made, kept so it can be undone. A structure edit keeps the
// ids of the elements selected before it and of those selected after it, so undo
// and redo select them again.
export type Change = {
  file: string;

  // Its text, or undefined where the file is not there.
  before?: string;
  after?: string;

  at?: { before: string[]; after: string[] };

  // Whether the texts hold one character per byte, for a file that was copied
  // in and may not be text.
  bytes?: boolean;
};

// Who made an edit: a person at the canvas, or an agent through MCP.
export type Actor = "human" | "agent";

// What some work did to a file as bytes, none where the file is not there.
export type Worked = { file: string; before?: Uint8Array; after?: Uint8Array };

// What a step was, for the person who reads the history.
export type About = { title: string; agent?: string };

// What lienzo did to the project, which the dev server knows.
export type Session = {
  // Every step of the files' texts, by commands or by the agents on notes.
  ledger: Ledger;

  // Every step kept, oldest first, undone or not.
  steps(): StepData[];

  // What a step did to each file, or undefined when it is not kept.
  textsOf(id: number): Change[] | undefined;

  // How the files that later steps touched differ now from what a step left.
  // Step 0 is the start. Undefined when the step is not kept.
  since(id: number): Promise<Change[] | undefined>;

  // Calls the point after a step by a name, or by none with an empty one.
  name(id: number, name: string): Result;

  // Puts every file that later steps touched back as a step left it, as a step
  // of its own. Step 0 is the start.
  returnTo(id: number, who: Pick<Project, "by" | "agent" | "claim">): Promise<Result>;

  // An agent ended its work, some of it perhaps without a command. `sinceOf` is
  // when its work on a file began.
  worked(changes: Worked[], sinceOf: (file: string) => number, about: About): void;

  // An agent's work since a time was taken out of these files, or put back,
  // without a command.
  restored(changes: Worked[], since: number, about: About): void;
};

export type Project = {
  root: string;
  name: string;
  classAttribute: ClassAttribute;

  // Whether class names are Tailwind utilities, which override each other.
  tailwind: boolean;

  // The keys that the elements of its files keep through edits.
  identity: Identity;

  // Whether answers name an element by its id, as the canvas needs. An agent
  // and a terminal read `file:line:column`.
  ids?: boolean;

  // Who runs the command, a person when absent.
  by?: Actor;

  // The name of the agent that runs it.
  agent?: string;

  // Whether the command came through a share, from someone other than the
  // developer.
  guest?: boolean;

  // The GitHub login of the person who sent it, when they signed in.
  account?: string;

  // Called with what one edit wrote, one change per file. Undo takes them back
  // together.
  record?: (changes: Change[]) => void;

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

  // What went wrong in the server, its pages and the canvas, the last first.
  // Absent outside a dev server.
  problems?: () => Problem[];

  // The view that was drawn after a step, by the step, of the pictures this
  // caller may see. Absent outside a dev server.
  pictured?: () => Map<number, PageView>;

  // The origin that served the request, ending in "/". Absent outside a dev
  // server.
  site?: string;

  // The path the site is served under, ending in "/". Absent where the dev
  // server does not say it, as under Next, and outside one.
  base?: string;
};

// What lienzo reads of a package.json.
export type Manifest = {
  name?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  exports?: unknown;

  // The file that describes to an editor what the package adds to HTML.
  "web-types"?: unknown;
};

export async function manifestOf(root: string): Promise<Manifest> {
  const file = Bun.file(path.join(root, "package.json"));

  return (await file.exists()) ? ((await file.json()) as Manifest) : {};
}

export function needsOf(manifest: Manifest): Record<string, string> {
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
    identity: identityOf(absolute),
  };
}

const identityOf = (root: string) => identity(shelfIn(shelfOf(root)), languageOf);

// A project as text, for the process that serves its pages. The identity is
// functions, so that process makes its own over the same records.
export const packed = (project: Project) => JSON.stringify({ ...project, identity: undefined });

export function unpacked(text: string): Project {
  const project = JSON.parse(text) as Omit<Project, "identity">;

  return { ...project, identity: identityOf(project.root) };
}
