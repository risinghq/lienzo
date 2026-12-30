// The log of what was done to a project, one entry per step, oldest first. All
// that lienzo knows of its history follows from it: what undo and redo reach,
// which work is its own, and the steps a person can return to.
import type { Actor } from "./project.ts";

// What a step did to one file: the keys of its texts before and after, null
// where the file is not there. `bytes` is as in a `Change`.
export type Touch = { file: string; from: string | null; to: string | null; bytes?: true };

export type Edited = {
  by: Actor;
  agent?: string;
  title: string;
  touched: Touch[];

  // What the files went through that no entry before saw, when an agent wrote
  // some of it with its own tools. Undo does not know these.
  passed?: Touch[];
};

export type Happened =
  | ({ kind: "edit" } & Edited)
  // The work of a note's agent since a time was taken out, or put back.
  | ({ kind: "flip"; since: number } & Edited)
  | { kind: "canvas"; canvas: string; before: string; after: string }
  | { kind: "undo" | "redo"; of: number }
  // A file changed outside lienzo, so undo stops there.
  | { kind: "cleared" }
  // A person named the point after a step, or took its name out with an empty one.
  | { kind: "name"; of: number; name: string };

export type Entry = Happened & { id: number; time: number };

export type Texts = Map<string, Uint8Array>;

export type Log = {
  known: Entry[];

  // Keeps a step with the texts it names, and returns its id, which is higher
  // than all before it.
  keep(happened: Happened, time: number, texts: Texts): number;

  textOf(key: string): Uint8Array | undefined;
};

// A log that ends with the process.
export function memoryLog(): Log {
  const kept: Texts = new Map();
  let last = 0;

  return {
    known: [],

    keep(_, __, texts) {
      for (const [key, text] of texts) kept.set(key, text);
      return ++last;
    },

    textOf: (key) => kept.get(key),
  };
}
