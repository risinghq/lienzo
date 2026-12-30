import { createHash } from "node:crypto";
import path from "node:path";
import { contentAt } from "../project/content.ts";
import { perFile } from "../project/history.ts";
import type { Change, Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import type { Params } from "./command.ts";

export type Call = { name: string; params: Params };
export type Dispatch = (project: Project, name: string, params: Params) => Promise<Result>;

// `named` is the address of the last element that a call took from another one.
export type Staged =
  | { ok: true; changes: Change[]; named?: string }
  | { ok: false; reason: string };

// The project with every write held in memory, where the next read finds it.
// `changes` is the edit log: each file's text before and after, in order.
function holding(project: Project): { held: Project; changes: Change[] } {
  const changes: Change[] = [];
  const staged = new Map(project.staged);

  return { held: { ...project, staged, record: (made) => changes.push(...made) }, changes };
}

// `$1` is the element the first call answers with, `$2` that of the second.
const ANSWER = /^\$(\d+)$/;

// The element that a value takes from an earlier call, when it takes one.
function answered(value: string, answers: Result[]): string | undefined {
  const number = ANSWER.exec(value)?.[1];
  if (number === undefined) return undefined;

  const answer = answers[Number(number) - 1];
  const { at } = (answer?.ok ? (answer.data ?? {}) : {}) as { at?: unknown };
  if (typeof at !== "string")
    throw new Error(`${value} names no earlier call that answers with an element`);

  return at;
}

// Runs calls in order, each on the text the one before wrote. Nothing reaches
// the disk.
export async function stage(project: Project, calls: Call[], dispatch: Dispatch): Promise<Staged> {
  const { held, changes } = holding(project);
  const answers: Result[] = [];
  let named: string | undefined;

  for (const { name, params } of calls) {
    const { at, to } = params;
    const from = { at: at && answered(at, answers), to: to && answered(to, answers) };
    named = from.at ?? named;

    const result = await dispatch(held, name, {
      ...params,
      ...(from.at !== undefined && { at: from.at }),
      ...(from.to !== undefined && { to: from.to }),
    });
    if (!result.ok) return { ok: false, reason: `${name}: ${result.reason}` };
    answers.push(result);
  }

  return { ok: true, changes, named };
}

export const digest = (text: string): string => createHash("sha256").update(text).digest("hex");

// Runs an edit of several files as one step: all of them are written, or none.
// It answers as `work` does.
export async function together(
  project: Project,
  work: (held: Project) => Promise<Result>,
): Promise<Result> {
  // A list of calls is already written or refused as a whole.
  if (project.staged) return work(project);

  const { held, changes } = holding(project);
  const result = await work(held);
  if (!result.ok) return result;

  const written = await commitStaged(project, changes);

  return written.ok ? { ...result, changed: written.changed } : written;
}

// Writes staged changes to the disk and into the project's history. A file
// that changed since the stage began is refused, so nothing is overwritten.
export async function commitStaged(project: Project, changes: Change[]): Promise<Result> {
  const files = perFile(changes);
  project.claim?.(files.map(({ file }) => file));

  for (const { file, before } of files) {
    if ((await contentAt(path.join(project.root, file))) !== before)
      return { ok: false, reason: `${file} changed while the edit was staged` };
  }

  // A staged call writes text and removes no file.
  for (const { file, after = "" } of files) await Bun.write(path.join(project.root, file), after);
  project.record?.(changes);

  return { ok: true, changed: files.map(({ file }) => file) };
}
