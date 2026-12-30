import { readdir } from "node:fs/promises";
import path from "node:path";

// Folders that hold installed or built code, not the project's source.
const SKIPPED = new Set(["node_modules", "dist", "build", "out", "coverage"]);

export const isSkipped = (folder: string) => folder.startsWith(".") || SKIPPED.has(folder);

async function walk(root: string, folder: string, extensions: string[]): Promise<string[]> {
  const entries = await readdir(path.join(root, folder), { withFileTypes: true });
  const found: string[] = [];

  for (const entry of entries) {
    const relative = path.posix.join(folder, entry.name);

    if (entry.isDirectory()) {
      if (!isSkipped(entry.name)) found.push(...(await walk(root, relative, extensions)));
    } else if (extensions.some((extension) => entry.name.endsWith(extension))) {
      found.push(relative);
    }
  }

  return found;
}

// The project's source files with one of the extensions, relative to its root, sorted.
export async function sourceFiles(root: string, ...extensions: string[]): Promise<string[]> {
  const found = await walk(root, "", extensions);

  return found.sort();
}
