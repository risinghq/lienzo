import path from "node:path";
import type { Result } from "../protocol.ts";
import type { Change, Project } from "./project.ts";

// Undo and redo for one dev server. It refuses to step over a file that
// changed since, because someone else's edit would be lost.
export function history(project: Project) {
  const done: Change[] = [];
  const undone: Change[] = [];

  async function write(change: Change, expected: string, wanted: string): Promise<Result> {
    const file = Bun.file(path.join(project.root, change.file));

    if ((await file.text()) !== expected) {
      done.length = 0;
      undone.length = 0;
      return { ok: false, reason: `${change.file} changed outside lienzo; history cleared` };
    }

    await Bun.write(file, wanted);

    return { ok: true, changed: [change.file] };
  }

  return {
    record(change: Change) {
      done.push(change);
      undone.length = 0;
    },

    async undo(): Promise<Result> {
      const change = done.at(-1);
      if (!change) return { ok: false, reason: "nothing to undo" };

      const result = await write(change, change.after, change.before);
      if (result.ok) undone.push(done.pop()!);

      return result;
    },

    async redo(): Promise<Result> {
      const change = undone.at(-1);
      if (!change) return { ok: false, reason: "nothing to redo" };

      const result = await write(change, change.before, change.after);
      if (result.ok) done.push(undone.pop()!);

      return result;
    },
  };
}
