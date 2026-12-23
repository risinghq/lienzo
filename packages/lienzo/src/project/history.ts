import { rm } from "node:fs/promises";
import path from "node:path";
import type { Followed, Moved, Placed, Result } from "../protocol.ts";
import { movedBack } from "./moved.ts";
import type { Actor, Change, Project, Session, Written } from "./project.ts";

type Edit = { changes: Change[]; by: Actor; time: number; moved?: Moved[] };

// A text that is undefined is a file that is not there.
type Step = { file: string; expected?: string; wanted?: string };

// What a run of changes comes to: one change per file, from its text before
// the first to its text after the last.
export function perFile(changes: Change[]): Change[] {
  const files = new Map<string, Change>();

  for (const { file, before, after, created } of changes) {
    const first = files.get(file) ?? { before, created };
    files.set(file, {
      file,
      before: first.before,
      after,
      ...(first.created && { created: true }),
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

  async function textOf(file: string): Promise<string | undefined> {
    const source = Bun.file(path.join(project.root, file));

    return (await source.exists()) ? source.text() : undefined;
  }

  // Every file is checked before any is written, so a refusal leaves the whole
  // edit in place.
  async function write(steps: Step[], select: Placed | Followed | undefined): Promise<Result> {
    for (const { file, expected } of steps) {
      if ((await textOf(file)) === expected) continue;

      done.length = 0;
      undone.length = 0;
      return { ok: false, reason: `${file} changed outside lienzo; history cleared` };
    }

    for (const { file, expected, wanted } of steps) {
      const whole = path.join(project.root, file);
      if (wanted === undefined) {
        await rm(whole);
        removed(file);
      } else {
        await Bun.write(whole, wanted);
        wrote(file, expected ?? "", wanted, "human");
      }
    }

    return { ok: true, changed: steps.map(({ file }) => file), data: select };
  }

  function wrote(file: string, before: string, after: string, by: Actor) {
    const known = writes.get(file);
    const seen = texts.get(file) ?? new Set();

    texts.set(file, seen.add(Bun.hash(before)).add(Bun.hash(after)));
    if (by === "human") people.set(file, Date.now());
    writes.set(file, { file, base: known?.base ?? before, wrote: after });
    written(path.join(project.root, file));
  }

  function removed(file: string) {
    writes.delete(file);
    people.set(file, Date.now());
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
        if (known) writes.set(file, { ...known, base: known.wrote });
      }
    },

    byPeople: (since) => [...people].filter(([, time]) => time > since).map(([file]) => file),

    async restored(files, since) {
      forget(files, since);

      for (const file of files) {
        const now = await textOf(file);
        if (now === undefined) continue;

        const known = writes.get(file);
        if (known && texts.get(file)?.has(Bun.hash(now)))
          writes.set(file, { ...known, wrote: now });
        written(path.join(project.root, file));
      }
    },
  };

  return {
    session,

    record(changes: Change[], moved?: Moved[], by: Actor = "human") {
      if (changes.length === 0) return;

      done.push({ changes, by, moved, time: Date.now() });
      undone.length = 0;
      for (const { file, before, after } of perFile(changes)) wrote(file, before, after, by);
    },

    async undo(): Promise<Result> {
      const edit = done.at(-1);
      if (!edit) return { ok: false, reason: "nothing to undo" };

      const steps = perFile(edit.changes).map((change) => ({
        file: change.file,
        expected: change.after,
        wanted: textBefore(change),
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
      }));
      const result = await write(steps, selectedAfter(edit));
      if (result.ok) done.push(undone.pop()!);

      return result;
    },
  };
}
