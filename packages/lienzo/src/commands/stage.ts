import { createHash } from "node:crypto";
import path from "node:path";
import type { Change, Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import type { Params } from "./command.ts";

export type Call = { name: string; params: Params };
export type Dispatch = (project: Project, name: string, params: Params) => Promise<Result>;

export type Staged = { ok: true; changes: Change[] } | { ok: false; reason: string };

// Runs calls in order against text held in memory. Each call sees what the one
// before wrote, and nothing reaches the disk. The changes it returns are the
// edit log of the calls: each file's text before and after, in order.
export async function stage(project: Project, calls: Call[], dispatch: Dispatch): Promise<Staged> {
  const changes: Change[] = [];
  const held: Project = {
    ...project,
    staged: new Map(project.staged),
    record: (change) => changes.push(change),
  };

  for (const call of calls) {
    const result = await dispatch(held, call.name, call.params);
    if (!result.ok) return { ok: false, reason: `${call.name}: ${result.reason}` };
  }

  return { ok: true, changes };
}

export const digest = (text: string): string => createHash("sha256").update(text).digest("hex");

// Writes staged changes to the disk and into the project's history. A file
// that changed since the stage began is refused, so nothing is overwritten.
export async function commitStaged(project: Project, changes: Change[]): Promise<Result> {
  const first = new Map<string, string>();
  const last = new Map<string, string>();
  for (const change of changes) {
    if (!first.has(change.file)) first.set(change.file, change.before);
    last.set(change.file, change.after);
  }

  for (const [file, before] of first) {
    const now = await Bun.file(path.join(project.root, file)).text();
    if (now !== before) return { ok: false, reason: `${file} changed while the edit was staged` };
  }

  for (const [file, text] of last) await Bun.write(path.join(project.root, file), text);
  for (const change of changes) project.record?.(change);

  return { ok: true, changed: [...last.keys()] };
}
