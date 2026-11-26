import { readdir } from "node:fs/promises";
import path from "node:path";

// Folders that hold installed or built code, not the project's source.
const SKIPPED = new Set(["node_modules", "dist", "build", "out", "coverage"]);

async function walk(root: string, folder: string, extension: string): Promise<string[]> {
  const entries = await readdir(path.join(root, folder), { withFileTypes: true });
  const found: string[] = [];

  for (const entry of entries) {
    const relative = path.posix.join(folder, entry.name);

    if (entry.isDirectory()) {
      const skipped = entry.name.startsWith(".") || SKIPPED.has(entry.name);
      if (!skipped) found.push(...(await walk(root, relative, extension)));
    } else if (entry.name.endsWith(extension)) {
      found.push(relative);
    }
  }

  return found;
}

// The project's source files with an extension, relative to its root, sorted.
export async function sourceFiles(root: string, extension: string): Promise<string[]> {
  const found = await walk(root, "", extension);

  return found.sort();
}
