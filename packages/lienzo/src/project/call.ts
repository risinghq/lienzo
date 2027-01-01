import type { PageView, Problem, Question, Result, StepData } from "../protocol.ts";
import type { About, Actor, Change, Worked } from "./change.ts";
import type { Holds } from "./holds.ts";
import type { Ledger } from "./ledger.ts";

// Who runs a command and how. Every call has its own.
export type Call = {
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

  // Text a command wrote that is not on disk yet. A read sees it, a write
  // replaces it. Present only inside `stage`.
  staged?: Map<string, string>;
};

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
  returnTo(id: number, who: Pick<Call, "by" | "agent" | "claim">): Promise<Result>;

  // An agent ended its work, some of it perhaps without a command. `sinceOf` is
  // when its work on a file began.
  worked(changes: Worked[], sinceOf: (file: string) => number, about: About): void;

  // An agent's work since a time was taken out of these files, or put back,
  // without a command.
  restored(changes: Worked[], since: number, about: About): void;
};

// What a running dev server adds to a project. A command that runs in a
// terminal has none of it.
export type Served = {
  // The files each note's agent holds.
  holds: Holds;

  // Called with the absolute path of each file a command reads, so the canvas
  // hears when it changes.
  follow: (file: string) => void;

  // Asks the open canvas what only it knows.
  ask: (name: Question["name"], about?: string) => Promise<Result>;

  session: Session;

  // What went wrong in the server, its pages and the canvas, the last first.
  problems: () => Problem[];

  // The view that was drawn after a step, by the step, of the pictures this
  // caller may see.
  pictured: () => Map<number, PageView>;

  // The origin that served the request, ending in "/".
  site: string;
};
