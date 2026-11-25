import path from "node:path";
import type { Project } from "../project/project.ts";
import type { Result } from "../protocol.ts";
import { parseLocation, type Location } from "../source/location.ts";
import type { Patch } from "../source/patch.ts";

// Reads the file a location names. A location outside the project is an error.
export async function open(project: Project, at: string) {
  const location = parseLocation(at);
  const file = path.resolve(project.root, location.file);

  if (path.relative(project.root, file).startsWith("..")) {
    throw new Error(`${location.file} is outside the project`);
  }

  return { location, file, source: await Bun.file(file).text() };
}

// Applies a patch to the file a location names and records it for undo.
export async function edit(
  project: Project,
  at: string,
  patch: (source: string, location: Location) => Patch,
): Promise<Result> {
  const { location, file, source } = await open(project, at);

  const patched = patch(source, location);
  if (!patched.ok) return patched;
  if (patched.code === source) return { ok: true, changed: [] };

  await Bun.write(file, patched.code);
  project.record?.({ file: location.file, before: source, after: patched.code });

  return { ok: true, changed: [location.file] };
}
