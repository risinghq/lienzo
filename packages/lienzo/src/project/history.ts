import { rm } from "node:fs/promises";
import path from "node:path";
import type { Followed, Moved, Placed, Result } from "../protocol.ts";
import { contentAt, textIn, writeContent } from "./content.ts";
import { ledger, type Step, type Steps } from "./ledger.ts";
import { movedBack } from "./moved.ts";
import type { Actor, Change, Project, Session } from "./project.ts";

type Edit = { changes: Change[]; by: Actor; time: number; moved?: Moved[] };

// A step to write, its texts held as `bytes` says.
type Rewrite = Step & { bytes?: boolean };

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

const forward = ({ file, before, after, created, bytes }: Change): Rewrite => ({
  file,
  before: created ? undefined : before,
  after,
  bytes,
});

const back = (change: Change): Rewrite => {
  const { before, after, ...rest } = forward(change);

  return { ...rest, before: after, after: before };
};

// The step with its texts as a plain read of the file gives them.
function read({ file, before, after, bytes }: Rewrite): Step {
  const plain = (text?: string) => (text === undefined ? undefined : textIn(text, bytes));

  return { file, before: plain(before), after: plain(after) };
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
// changed since, because someone else's edit would be lost. Every write goes
// into the ledger, an undo's too. `written` hears the absolute path of each file
// once it is on disk. Without `kept`, the ledger ends with the process.
export function history(
  project: Project,
  written: (file: string) => void = () => {},
  kept?: Steps,
) {
  const done: Edit[] = [];
  const undone: Edit[] = [];
  const steps = ledger(kept);

  function wrote(step: Step, by: Actor) {
    steps.add(step, by);
    if (step.after !== undefined) written(path.join(project.root, step.file));
  }

  // Every file is checked before any is written, so a refusal leaves the whole
  // edit in place.
  async function write(
    rewrites: Rewrite[],
    select: Placed | Followed | undefined,
  ): Promise<Result> {
    for (const { file, before, bytes } of rewrites) {
      if ((await contentAt(path.join(project.root, file), bytes)) === before) continue;

      done.length = 0;
      undone.length = 0;
      return { ok: false, reason: `${file} changed outside lienzo; history cleared` };
    }

    for (const rewrite of rewrites) {
      const { file, after, bytes } = rewrite;
      const whole = path.join(project.root, file);
      if (after === undefined) await rm(whole);
      else await writeContent(whole, after, bytes);

      wrote(read(rewrite), "human");
    }

    return { ok: true, changed: rewrites.map(({ file }) => file), data: select };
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
    ledger: steps,

    edits: () =>
      done.flatMap(({ changes, by }) => perFile(changes).map(({ file }) => ({ file, by }))),

    restored(restored, since) {
      forget(
        restored.map(({ file }) => file),
        since,
      );
      for (const step of restored) wrote(step, "agent");
    },
  };

  return {
    session,

    record(changes: Change[], moved?: Moved[], by: Actor = "human") {
      if (changes.length === 0) return;

      done.push({ changes, by, moved, time: Date.now() });
      undone.length = 0;
      for (const change of perFile(changes)) wrote(read(forward(change)), by);
    },

    async undo(): Promise<Result> {
      const edit = done.at(-1);
      if (!edit) return { ok: false, reason: "nothing to undo" };

      const result = await write(perFile(edit.changes).map(back), selectedBefore(edit));
      if (result.ok) undone.push(done.pop()!);

      return result;
    },

    async redo(): Promise<Result> {
      const edit = undone.at(-1);
      if (!edit) return { ok: false, reason: "nothing to redo" };

      const result = await write(perFile(edit.changes).map(forward), selectedAfter(edit));
      if (result.ok) done.push(undone.pop()!);

      return result;
    },
  };
}
