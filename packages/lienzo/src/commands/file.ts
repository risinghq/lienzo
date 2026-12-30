import path from "node:path";
import { addressesIn, idOf, idsIn, locate } from "../project/address.ts";
import { placing } from "../project/history.ts";
import type { Change, Project } from "../project/project.ts";
import type { Placed, Result } from "../protocol.ts";
import { fileOf, offsetOf, type Location } from "../source/location.ts";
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

// Reads the file that holds an element, and where in it the element starts.
export async function open(project: Project, at: string) {
  const { file, source } = await read(project, fileOf(at));

  return { location: locate(project, at, source), file, source };
}

// Reads the file that holds all the elements, and where in it each starts.
export async function openTogether(project: Project, elements: string[]) {
  const file = fileOf(elements[0]!);
  const { source } = await read(project, file);

  return { file, source, locations: elements.map((at) => locate(project, at, source)) };
}

// An element's address, however it was given, as the command's caller reads it.
export async function addressed(project: Project, at: string): Promise<string> {
  const { location, source } = await open(project, at);

  return addressesIn(project, location.file, source)(offsetOf(source, location));
}

// Applies a patch to a file of the project and records it for undo. `elements`
// are the ones selected before the edit, which undo selects again when the
// patch moves the selection.
export async function editFile(
  project: Project,
  relative: string,
  patch: (source: string) => Patch,
  elements: string[] = [],
): Promise<Result> {
  const { file, source } = await read(project, relative);

  const patched = patch(source);
  if (!patched.ok) return patched;
  if (patched.code === source) return { ok: true, changed: [] };

  const { code, select, traces = select?.map((to) => ({ to })) } = patched;
  if (!project.staged) project.claim?.([relative]);
  const before = select && elements.map((at) => idOf(project, at, source));

  // Before the write: a dev server reads the new text as soon as it is there.
  project.identity.edited(relative, source, code, traces);

  const change: Change = { file: relative, before: source, after: code };
  let data: Placed | undefined;
  if (before?.length && select) {
    change.at = { before, after: select.map(idsIn(project, relative, code)) };
    data = placing(select.map(addressesIn(project, relative, code)));
  }

  if (project.staged) project.staged.set(file, code);
  else await Bun.write(file, code);
  project.record?.([change]);

  return { ok: true, changed: [relative], data, rung: patched.rung };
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
  project.record?.([{ file: relative, after: code }]);

  return { ok: true, changed: [relative] };
}

// Copies bytes into a file the project does not have, as `createFile` does with
// code. A staged edit holds text only, so no list of calls may do this.
export async function copyIn(project: Project, relative: string, from: Blob): Promise<Result> {
  if (await exists(project, relative)) return { ok: false, reason: `${relative} exists` };

  const content = Buffer.from(await from.arrayBuffer());
  project.claim?.([relative]);
  await Bun.write(path.resolve(project.root, relative), content);
  project.record?.([{ file: relative, after: content.toString("latin1"), bytes: true }]);

  return { ok: true, changed: [relative] };
}

// Applies a patch to the file that holds an element.
export function edit(
  project: Project,
  at: string,
  patch: (source: string, location: Location) => Patch,
): Promise<Result> {
  return editTogether(project, [at], (source, [location]) => patch(source, location!));
}

// Applies a patch to the file that holds all the elements.
export function editTogether(
  project: Project,
  elements: string[],
  patch: (source: string, places: Location[]) => Patch,
): Promise<Result> {
  return editFile(
    project,
    fileOf(elements[0]!),
    (source) =>
      patch(
        source,
        elements.map((at) => locate(project, at, source)),
      ),
    elements,
  );
}
