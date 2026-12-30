import { createHash } from "node:crypto";
import type { Actor } from "./project.ts";

// What some work did to a file: its text before and after, none where the file
// is not there.
export type Step = { file: string; before?: string; after?: string };

// The digests of a file's texts before and after some work, null where the file
// is not there, who did it, and when, in ms.
type Noted = { file: string; from: string | null; to: string | null; by: Actor; time: number };

// The texts one file had, by digest, each with those a step led it to.
type Texts = Map<string | null, Set<string | null>>;

// A digest outlives the process, so its hash must not change with the runtime.
export const digest = (content: string | Uint8Array) =>
  createHash("sha256").update(content).digest("hex").slice(0, 24);

const digestOf = (text: string | undefined) => (text === undefined ? null : digest(text));

// What lienzo and the agents on its notes did to each file, whichever way they
// wrote it. A file holds nobody else's work when steps lead from its text in
// the last commit to its text now. So a commit, a pull or a switch of branches
// changes nothing here.
export function ledger() {
  const files = new Map<string, Texts>();
  const people = new Map<string, number>();

  function add({ file, from, to, by, time }: Noted) {
    const texts: Texts = files.get(file) ?? new Map();

    texts.set(from, (texts.get(from) ?? new Set()).add(to));
    if (!texts.has(to)) texts.set(to, new Set());
    files.set(file, texts);
    if (by === "human") people.set(file, time);
  }

  // Whether a step began or ended at this text.
  const knows = (file: string, text: string | undefined) =>
    files.get(file)?.has(digestOf(text)) ?? false;

  function leads({ file, before, after }: Step): boolean {
    const texts = files.get(file);
    const reached = new Set([digestOf(before)]);
    // The loop also visits what is added to the set on the way.
    for (const text of reached) {
      for (const next of texts?.get(text) ?? []) reached.add(next);
    }

    return reached.has(digestOf(after));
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

export type Ledger = Omit<ReturnType<typeof ledger>, "add">;
