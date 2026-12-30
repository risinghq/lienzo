import type { About, Project } from "./project.ts";
import { between, differing, overlaid, restore, snapshot } from "./snapshot.ts";

// What agents did for one note: the project's tree before and after, and the
// files between them that are theirs. It runs while `after` is absent, and ends
// with the agent's run. The next run on the note goes on with it until the note
// is resolved, which closes it.
export type Turn = {
  since: number;
  // A later run on the note: when it began, and the files whose work it goes on
  // with. The other files begin with it.
  run?: { since: number; kept: string[] };
  before: string;
  after?: string;
  files: string[];
  undone: boolean;
  closed?: boolean;
};

type Running = Turn & { after?: undefined };

export const isRunning = (turn: Turn | undefined): turn is Running =>
  turn !== undefined && turn.after === undefined;

async function startTurn(project: Project): Promise<Turn | undefined> {
  const since = Date.now();
  const before = await snapshot(project.root);

  return before === undefined ? undefined : { since, before, files: [], undone: false };
}

// The turn for an agent's next run on a note. After a run that the note did not
// close, the agent's files keep the text its work began at, unless someone
// changed them since: that work is not the agent's to take back.
export async function nextTurn(
  project: Project,
  turn: Turn | undefined,
): Promise<Turn | undefined> {
  if (isRunning(turn)) return turn;

  const next = await startTurn(project);
  if (!next || !turn?.after || turn.closed || turn.undone) return next;

  const { root } = project;
  const since = new Set((await differing(root, turn.after, next.before)).map(({ file }) => file));
  const kept = turn.files.filter((file) => !since.has(file));
  if (kept.length === 0) return next;

  const before = await overlaid(root, next.before, turn.before, kept);
  return { ...next, since: turn.since, run: { since: next.since, kept }, before };
}

// A file a person edited on the canvas meanwhile holds their work too, so it
// is not the agent's to take back. Nor are the files that `others` hold.
export async function endTurn(
  project: Project,
  turn: Turn,
  others: string[],
  about: About,
): Promise<Turn> {
  const after = await snapshot(project.root);
  if (after === undefined) return turn;

  const changed = (await differing(project.root, turn.before, after)).filter(
    ({ file }) => !others.includes(file),
  );
  const { session } = project;
  const byPeople = new Set(session?.ledger.byPeople(turn.since));
  const sinceOf = (file: string) =>
    !turn.run || turn.run.kept.includes(file) ? turn.since : turn.run.since;
  session?.worked(await between(project.root, turn.before, after, changed), sinceOf, about);
  const files = changed.map(({ file }) => file).filter((file) => !byPeople.has(file));

  return { ...turn, after, files };
}

// Starts an open turn over from a tree, except for the files its agent holds,
// whose work it goes on with.
export async function restartTurn(
  project: Project,
  turn: Turn,
  from: string,
  held: string[],
): Promise<void> {
  turn.before = await overlaid(project.root, from, turn.before, held);
  if (held.length > 0) return;

  turn.since = Date.now();
  delete turn.run;
}

// Leaves a change that someone else made to these files, up to a tree, out of an
// open turn.
export async function passTurn(
  project: Project,
  turn: Turn,
  to: string,
  files: string[],
): Promise<void> {
  turn.before = await overlaid(project.root, turn.before, to, files);
}

// Takes the turn's files back to what they were, or forward again after an
// undo. A file that is no longer as the turn left it stays, and is `left`.
export async function flipTurn(
  project: Project,
  turn: Turn,
  about: About,
): Promise<{ changed: string[]; left: string[] }> {
  const { root } = project;
  if (turn.after === undefined) throw new Error("the turn has not ended");

  const [from, to] = turn.undone ? [turn.before, turn.after] : [turn.after, turn.before];
  const now = await snapshot(root);
  if (now === undefined) throw new Error("the project is not in a git repository");

  const since = new Set((await differing(root, from, now)).map(({ file }) => file));
  const own = new Set(turn.files);
  const steps = (await differing(root, from, to)).filter(({ file }) => own.has(file));
  const free = steps.filter(({ file }) => !since.has(file));
  if (free.length === 0) {
    throw new Error(`${turn.files.join(", ")} changed since; nothing was put back`);
  }

  await restore(root, to, free);
  const changed = free.map(({ file }) => file);
  project.session?.restored(await between(root, from, to, free), turn.since, about);

  return { changed, left: turn.files.filter((file) => since.has(file)) };
}
