import path from "node:path";
import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import { parseLocation, type Location } from "../source/location.ts";
import type { Patch } from "../source/patch.ts";

// Reads a file of the project. A path outside the project is an error.
export async function read(project: Project, relative: string) {
  const file = path.resolve(project.root, relative);

  if (path.relative(project.root, file).startsWith("..")) {
    throw new Error(`${relative} is outside the project`);
  }

  return { file, source: await Bun.file(file).text() };
}

// Reads the file a location names.
export async function open(project: Project, at: string) {
  const location = parseLocation(at);

  return { location, ...(await read(project, location.file)) };
}

// Applies a patch to a file of the project and records it for undo.
export async function editFile(
  project: Project,
  relative: string,
  patch: (source: string) => Patch,
): Promise<Result> {
  const { file, source } = await read(project, relative);

  const patched = patch(source);
  if (!patched.ok) return patched;
  if (patched.code === source) return { ok: true, changed: [] };

  await Bun.write(file, patched.code);
  project.record?.({ file: relative, before: source, after: patched.code });

  return { ok: true, changed: [relative] };
}

// Applies a patch to the file a location names.
export function edit(
  project: Project,
  at: string,
  patch: (source: string, location: Location) => Patch,
): Promise<Result> {
  const location = parseLocation(at);

  return editFile(project, location.file, (source) => patch(source, location));
}
