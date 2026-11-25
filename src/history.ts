import path from "node:path";
import type { Result } from "./protocol.ts";
import type { Change, Project } from "./project.ts";

// Undo and redo for one dev server. It refuses to step over a file that
// changed since, because someone else's edit would be lost.
export function history(project: Project) {
  const done: Change[] = [];
  const undone: Change[] = [];

  async function move(from: Change[], to: Change[], back: boolean): Promise<Result> {
    const change = from.at(-1);
    if (!change) return { ok: false, reason: back ? "nothing to undo" : "nothing to redo" };
    const file = Bun.file(path.join(project.root, change.file));
    const [expected, wanted] = back ? [change.after, change.before] : [change.before, change.after];
    if ((await file.text()) !== expected) {
      from.length = 0;
      return { ok: false, reason: `${change.file} changed outside lienzo; history cleared` };
    }
    await Bun.write(file, wanted);
    to.push(from.pop()!);
    return { ok: true, changed: [change.file] };
  }

  return {
    record(change: Change) {
      done.push(change);
      undone.length = 0;
    },
    undo: () => move(done, undone, true),
    redo: () => move(undone, done, false),
  };
}
