import { createHash } from "node:crypto";
import type { Actor } from "./project.ts";

// What some work did to a file: its text before and after, none where the file
// is not there.
export type Step = { file: string; before?: string; after?: string };

// A step as the ledger keeps it: the digests of its texts, who made it, and
// when, in ms.
export type Noted = { file: string; from: string; to: string; by: Actor; time: number };

// The steps known from before, and what keeps each new one.
export type Steps = { known: Noted[]; keep: (step: Noted) => void };

// The texts one file had, by digest, each with those a step led it to.
type Texts = Map<string, Set<string>>;

const FORGETFUL: Steps = { known: [], keep: () => {} };

// A digest outlives the process, so its hash must not change with the runtime.
const digest = (text: string | undefined) =>
  text === undefined ? "absent" : createHash("sha256").update(text).digest("hex").slice(0, 24);

// What lienzo and the agents on its notes did to each file, whichever way they
// wrote it. A file holds nobody else's work when steps lead from its text in
// the last commit to its text now. So a commit, a pull or a switch of branches
// changes nothing here.
export function ledger({ known, keep }: Steps = FORGETFUL) {
  const files = new Map<string, Texts>();
  const people = new Map<string, number>();

  function learn({ file, from, to, by, time }: Noted) {
    const texts: Texts = files.get(file) ?? new Map();

    texts.set(from, (texts.get(from) ?? new Set()).add(to));
    if (!texts.has(to)) texts.set(to, new Set());
    files.set(file, texts);
    if (by === "human") people.set(file, time);
  }

  known.forEach(learn);

  function add({ file, before, after }: Step, by: Actor) {
    const step = { file, from: digest(before), to: digest(after), by, time: Date.now() };

    learn(step);
    keep(step);
  }

  // Whether a step began or ended at this text.
  const knows = (file: string, text: string | undefined) =>
    files.get(file)?.has(digest(text)) ?? false;

  function leads({ file, before, after }: Step): boolean {
    const texts = files.get(file);
    const reached = new Set([digest(before)]);
    // The loop also visits what is added to the set on the way.
    for (const text of reached) {
      for (const next of texts?.get(text) ?? []) reached.add(next);
    }

    return reached.has(digest(after));
  }

  return {
    add,
    knows,
    leads,
    files: () => [...files.keys()],

    // The files a person's edits wrote since a time in ms, undone or not.
    byPeople: (since: number) =>
      [...people].filter(([, time]) => time > since).map(([file]) => file),
  };
}

export type Ledger = ReturnType<typeof ledger>;
