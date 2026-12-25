import path from "node:path";
import { writeContent } from "../project/content.ts";
import type { Change, Project } from "../project/project.ts";
import type { Placed, Result } from "../protocol.ts";
import { formatLocation, parseLocation, positionOf, type Location } from "../source/location.ts";
import type { Patch } from "../source/patch.ts";

// Reads a file of the project. A path outside the project is an error.
export async function read(project: Project, relative: string) {
  const file = path.resolve(project.root, relative);

  if (path.relative(project.root, file).startsWith("..")) {
    throw new Error(`${relative} is outside the project`);
  }

  const source = project.staged?.get(file) ?? (await Bun.file(file).text());
  project.follow?.(file);

  return { file, source };
}

// Reads the file a location names.
export async function open(project: Project, at: string) {
  const location = parseLocation(at);

  return { location, ...(await read(project, location.file)) };
}

// Applies a patch to a file of the project and records it for undo. `at` is
// the element selected before the edit, which undo selects again when the
// patch moves the selection.
export async function editFile(
  project: Project,
  relative: string,
  patch: (source: string) => Patch,
  at?: string,
): Promise<Result> {
  const { file, source } = await read(project, relative);

  const patched = patch(source);
  if (!patched.ok) return patched;
  if (patched.code === source) return { ok: true, changed: [] };

  const change: Change = { file: relative, before: source, after: patched.code };
  const { select } = patched;
  let placed: Placed | undefined;

  if (select !== undefined && at !== undefined) {
    const after =
      select === null
        ? null
        : formatLocation({ file: relative, ...positionOf(patched.code, select) });

    change.at = { before: at, after };
    placed = { at: after };
  }

  if (project.staged) project.staged.set(file, patched.code);
  else {
    project.claim?.([relative]);
    await Bun.write(file, patched.code);
  }
  project.record?.([change]);

  return { ok: true, changed: [relative], data: placed, rung: patched.rung };
}

export async function exists(project: Project, relative: string): Promise<boolean> {
  const file = path.resolve(project.root, relative);

  return project.staged?.has(file) || (await Bun.file(file).exists());
}

// Writes a file the project does not have and records it for undo, which
// removes it.
export async function createFile(
  project: Project,
  relative: string,
  code: string,
): Promise<Result> {
  if (await exists(project, relative)) return { ok: false, reason: `${relative} exists` };

  const file = path.resolve(project.root, relative);
  if (project.staged) project.staged.set(file, code);
  else {
    project.claim?.([relative]);
    await Bun.write(file, code);
  }
  project.record?.([{ file: relative, before: "", after: code, created: true }]);

  return { ok: true, changed: [relative] };
}

// Copies bytes into a file the project does not have, as `createFile` does with
// code. A staged edit holds text only, so no list of calls may do this.
export async function copyIn(project: Project, relative: string, from: Blob): Promise<Result> {
  if (await exists(project, relative)) return { ok: false, reason: `${relative} exists` };

  const after = Buffer.from(await from.arrayBuffer()).toString("latin1");
  project.claim?.([relative]);
  await writeContent(path.resolve(project.root, relative), after, true);
  project.record?.([{ file: relative, before: "", after, created: true, bytes: true }]);

  return { ok: true, changed: [relative] };
}

// Applies a patch to the file a location names.
export function edit(
  project: Project,
  at: string,
  patch: (source: string, location: Location) => Patch,
): Promise<Result> {
  const location = parseLocation(at);

  return editFile(project, location.file, (source) => patch(source, location), at);
}
