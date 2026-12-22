import path from "node:path";
import type { Followed, Moved, Placed, Result } from "../protocol.ts";
import { movedBack } from "./moved.ts";
import type { Actor, Change, Project, Session, Written } from "./project.ts";

type Edit = { changes: Change[]; by: Actor; moved?: Moved[] };
type Step = { file: string; expected: string; wanted: string };

// What a run of changes comes to: one change per file, from its text before
// the first to its text after the last.
export function perFile(changes: Change[]): Change[] {
  const files = new Map<string, Change>();

  for (const { file, before, after } of changes) {
    files.set(file, { file, before: files.get(file)?.before ?? before, after });
  }

  return [...files.values()];
}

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

  // Every file is checked before any is written, so a refusal leaves the whole
  // edit in place.
  async function write(steps: Step[], select: Placed | Followed | undefined): Promise<Result> {
    for (const { file, expected } of steps) {
      if ((await Bun.file(path.join(project.root, file)).text()) === expected) continue;

      done.length = 0;
      undone.length = 0;
      return { ok: false, reason: `${file} changed outside lienzo; history cleared` };
    }

    for (const { file, expected, wanted } of steps) {
      await Bun.write(path.join(project.root, file), wanted);
      wrote(file, expected, wanted);
    }

    return { ok: true, changed: steps.map(({ file }) => file), data: select };
  }

  function wrote(file: string, before: string, after: string) {
    const known = writes.get(file);

    writes.set(file, { file, base: known?.base ?? before, wrote: after });
    written(path.join(project.root, file));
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
  };

  return {
    session,

    record(changes: Change[], moved?: Moved[], by: Actor = "human") {
      if (changes.length === 0) return;

      done.push({ changes, by, moved });
      undone.length = 0;
      for (const { file, before, after } of perFile(changes)) wrote(file, before, after);
    },

    async undo(): Promise<Result> {
      const edit = done.at(-1);
      if (!edit) return { ok: false, reason: "nothing to undo" };

      const steps = perFile(edit.changes).map(({ file, before, after }) => ({
        file,
        expected: after,
        wanted: before,
      }));
      const result = await write(steps, selectedBefore(edit));
      if (result.ok) undone.push(done.pop()!);

      return result;
    },

    async redo(): Promise<Result> {
      const edit = undone.at(-1);
      if (!edit) return { ok: false, reason: "nothing to redo" };

      const steps = perFile(edit.changes).map(({ file, before, after }) => ({
        file,
        expected: before,
        wanted: after,
      }));
      const result = await write(steps, selectedAfter(edit));
      if (result.ok) done.push(undone.pop()!);

      return result;
    },
  };
}
