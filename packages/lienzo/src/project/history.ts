import path from "node:path";
import type { Placed, Result } from "../protocol.ts";
import type { Actor, Change, Project, Session, Written } from "./project.ts";

type Made = { change: Change; by: Actor };

// Undo and redo for one dev server. It refuses to step over a file that
// changed since, because someone else's edit would be lost. It also keeps
// what it wrote to each file, which is the session a commit takes. `written`
// hears the absolute path of each file once it is on disk.
export function history(project: Project, written: (file: string) => void = () => {}) {
  const done: Made[] = [];
  const undone: Made[] = [];
  const writes = new Map<string, Written>();

  async function write(
    change: Change,
    expected: string,
    wanted: string,
    at: string | null | undefined,
  ): Promise<Result> {
    const file = Bun.file(path.join(project.root, change.file));

    if ((await file.text()) !== expected) {
      done.length = 0;
      undone.length = 0;
      return { ok: false, reason: `${change.file} changed outside lienzo; history cleared` };
    }

    await Bun.write(file, wanted);
    wrote(change.file, expected, wanted);

    const placed: Placed | undefined = at === undefined ? undefined : { at };

    return { ok: true, changed: [change.file], data: placed };
  }

  function wrote(file: string, before: string, after: string) {
    const known = writes.get(file);

    writes.set(file, { file, base: known?.base ?? before, wrote: after });
    written(path.join(project.root, file));
  }

  const session: Session = {
    written: () => [...writes.values()],

    edits: () => done.map(({ change, by }) => ({ file: change.file, by })),

    committed(files) {
      for (const file of files) {
        const known = writes.get(file);
        if (known) writes.set(file, { ...known, base: known.wrote });
      }
    },
  };

  return {
    session,

    record(change: Change, by: Actor = "human") {
      done.push({ change, by });
      undone.length = 0;
      wrote(change.file, change.before, change.after);
    },

    async undo(): Promise<Result> {
      const made = done.at(-1);
      if (!made) return { ok: false, reason: "nothing to undo" };

      const { change } = made;
      const result = await write(change, change.after, change.before, change.at?.before);
      if (result.ok) undone.push(done.pop()!);

      return result;
    },

    async redo(): Promise<Result> {
      const made = undone.at(-1);
      if (!made) return { ok: false, reason: "nothing to redo" };

      const { change } = made;
      const result = await write(change, change.before, change.after, change.at?.after);
      if (result.ok) done.push(undone.pop()!);

      return result;
    },
  };
}
