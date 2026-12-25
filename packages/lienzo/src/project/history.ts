import { rm } from "node:fs/promises";
import path from "node:path";
import type { Followed, Moved, Placed, Result } from "../protocol.ts";
import { contentAt, textIn, writeContent } from "./content.ts";
import { movedBack } from "./moved.ts";
import type { Actor, Change, Project, Session, Worked, Written } from "./project.ts";

type Edit = { changes: Change[]; by: Actor; time: number; moved?: Moved[] };

// A text that is undefined is a file that is not there.
type Step = { file: string; expected?: string; wanted?: string; bytes?: boolean };

// What a run of changes comes to: one change per file, from its text before
// the first to its text after the last.
export function perFile(changes: Change[]): Change[] {
  const files = new Map<string, Change>();

  for (const { file, before, after, created, bytes } of changes) {
    const first = files.get(file) ?? { before, created, bytes };
    files.set(file, {
      file,
      before: first.before,
      after,
      ...(first.created && { created: true }),
      ...(first.bytes && { bytes: true }),
    });
  }

  return [...files.values()];
}

const textBefore = ({ before, created }: Change) => (created ? undefined : before);

function selectedBefore({ changes, moved }: Edit): Placed | Followed | undefined {
  if (moved) return { moved: movedBack(moved) };

  const at = changes.find((change) => change.at)?.at;
  return at && { at: at.before };
}

function selectedAfter({ changes, moved }: Edit): Placed | Followed | undefined {
  if (moved) return { moved };

  const at = changes.findLast((change) => change.at)?.at;
  return at && { at: at.after };
}

// Undo and redo for one dev server. It refuses to step over a file that
// changed since, because someone else's edit would be lost. It also keeps
// what it wrote to each file, which is the session a commit takes. `written`
// hears the absolute path of each file once it is on disk.
export function history(project: Project, written: (file: string) => void = () => {}) {
  const done: Edit[] = [];
  const undone: Edit[] = [];
  const writes = new Map<string, Written>();
  // The digests of every text lienzo gave a file, and when a person last did.
  const texts = new Map<string, Set<number | bigint>>();
  const people = new Map<string, number>();

  // Every file is checked before any is written, so a refusal leaves the whole
  // edit in place.
  async function write(steps: Step[], select: Placed | Followed | undefined): Promise<Result> {
    for (const { file, expected, bytes } of steps) {
      if ((await contentAt(path.join(project.root, file), bytes)) === expected) continue;

      done.length = 0;
      undone.length = 0;
      return { ok: false, reason: `${file} changed outside lienzo; history cleared` };
    }

    for (const { file, expected, wanted, bytes } of steps) {
      const whole = path.join(project.root, file);
      if (wanted === undefined) {
        await rm(whole);
        removed(file);
        people.set(file, Date.now());
      } else {
        await writeContent(whole, wanted, bytes);
        const created = expected === undefined;
        wrote({ file, before: expected ?? "", after: wanted, created, bytes }, "human");
      }
    }

    return { ok: true, changed: steps.map(({ file }) => file), data: select };
  }

  function wrote({ file, before, after, created, bytes }: Change, by: Actor) {
    const known = writes.get(file);
    const seen = texts.get(file) ?? new Set();

    texts.set(file, seen.add(Bun.hash(before)).add(Bun.hash(after)));
    if (by === "human") people.set(file, Date.now());
    writes.set(file, {
      file,
      base: known?.base ?? before,
      wrote: after,
      created: known ? known.created : created,
      bytes,
    });
    written(path.join(project.root, file));
  }

  // A commit can have taken the file already, and the next one then removes it.
  function removed(file: string) {
    const known = writes.get(file);
    if (known && !known.created) writes.set(file, { ...known, wrote: undefined });
    else writes.delete(file);
  }

  // Counts work on a file as lienzo's. It goes on from what lienzo wrote before
  // when it began at a text lienzo gave the file. Otherwise it is a first write.
  function credit({ file, before, after }: Worked) {
    const seen = texts.get(file) ?? new Set();
    const entry = writes.get(file);
    const goesOn = before === undefined ? entry?.wrote === undefined : seen.has(Bun.hash(before));
    const known = goesOn ? entry : undefined;
    const base = known?.base ?? before ?? "";
    const created = known ? known.created : before === undefined;

    for (const text of [before, after]) if (text !== undefined) seen.add(Bun.hash(text));
    texts.set(file, seen);
    writes.set(file, { file, base, wrote: after, created });
    if (after === undefined) removed(file);
  }

  // Forgets an agent's edits to these files, whose texts are no longer theirs.
  function forget(files: string[], since: number) {
    const kept = done.filter(
      ({ by, time, changes }) =>
        by === "human" || time < since || !changes.some(({ file }) => files.includes(file)),
    );
    done.splice(0, done.length, ...kept);
    undone.length = 0;
  }

  const session: Session = {
    written: () => [...writes.values()],

    edits: () =>
      done.flatMap(({ changes, by }) => perFile(changes).map(({ file }) => ({ file, by }))),

    committed(files) {
      for (const file of files) {
        const known = writes.get(file);
        if (known?.wrote === undefined) writes.delete(file);
        else {
          const base = textIn(known.wrote, known.bytes);
          writes.set(file, { ...known, base, created: false });
        }
      }
    },

    byPeople: (since) => [...people].filter(([, time]) => time > since).map(([file]) => file),

    worked: (steps) => steps.forEach(credit),

    restored(steps, since) {
      forget(
        steps.map(({ file }) => file),
        since,
      );
      steps.forEach(credit);
      for (const { file, after } of steps)
        if (after !== undefined) written(path.join(project.root, file));
    },
  };

  return {
    session,

    record(changes: Change[], moved?: Moved[], by: Actor = "human") {
      if (changes.length === 0) return;

      done.push({ changes, by, moved, time: Date.now() });
      undone.length = 0;
      for (const change of perFile(changes)) wrote(change, by);
    },

    async undo(): Promise<Result> {
      const edit = done.at(-1);
      if (!edit) return { ok: false, reason: "nothing to undo" };

      const steps = perFile(edit.changes).map((change) => ({
        file: change.file,
        expected: change.after,
        wanted: textBefore(change),
        bytes: change.bytes,
      }));
      const result = await write(steps, selectedBefore(edit));
      if (result.ok) undone.push(done.pop()!);

      return result;
    },

    async redo(): Promise<Result> {
      const edit = undone.at(-1);
      if (!edit) return { ok: false, reason: "nothing to redo" };

      const steps = perFile(edit.changes).map((change) => ({
        file: change.file,
        expected: textBefore(change),
        wanted: change.after,
        bytes: change.bytes,
      }));
      const result = await write(steps, selectedAfter(edit));
      if (result.ok) done.push(undone.pop()!);

      return result;
    },
  };
}
