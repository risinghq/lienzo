import type { Project } from "./project.ts";
import { between, differing, overlaid, restore, snapshot } from "./snapshot.ts";

// What an agent did for one note: the project's tree before and after, and the
// files between them that are the agent's.
export type Turn = {
  since: number;
  before: string;
  after?: string;
  files: string[];
  undone: boolean;
};

export async function startTurn(project: Project): Promise<Turn | undefined> {
  const since = Date.now();
  const before = await snapshot(project.root);

  return before === undefined ? undefined : { since, before, files: [], undone: false };
}

// A file a person edited on the canvas meanwhile holds their work too, so it
// is not the agent's to take back. Nor are the files that `others` hold.
export async function endTurn(project: Project, turn: Turn, others: string[]): Promise<Turn> {
  const after = await snapshot(project.root);
  if (after === undefined) return turn;

  const changed = (await differing(project.root, turn.before, after))
    .map(({ file }) => file)
    .filter((file) => !others.includes(file));
  const byPeople = new Set(project.session?.byPeople(turn.since));
  project.session?.worked(await between(project.root, turn.before, after, changed));

  return { ...turn, after, files: changed.filter((file) => !byPeople.has(file)) };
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
  if (held.length === 0) turn.since = Date.now();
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
  project.session?.restored(await between(root, from, to, changed), turn.since);

  return { changed, left: turn.files.filter((file) => since.has(file)) };
}
