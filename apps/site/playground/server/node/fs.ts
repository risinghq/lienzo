// A folder stands while a file is in it, so making one does nothing.
import { entriesOf, has, isFolder, readBytes, readText, remove, write } from "../files.ts";

export async function mkdir() {}

export async function readdir(folder: string, options?: { withFileTypes?: boolean }) {
  const entries = entriesOf(folder);

  return options?.withFileTypes ? entries : entries.map(({ name }) => name);
}

export async function readFile(file: string, encoding?: string) {
  return encoding ? readText(file) : readBytes(file);
}

export async function rename(from: string, to: string) {
  write(to, readBytes(from));
  remove(from);
}

export async function rm(file: string, { force = false } = {}) {
  if (!force) readBytes(file);
  remove(file);
}

export async function stat(file: string) {
  if (!isFolder(file)) readBytes(file);

  return { isDirectory: () => isFolder(file), isFile: () => has(file), mtimeMs: Date.now() };
}

const refuse = async () => {
  throw new Error("the playground keeps no such file");
};

export { refuse as chmod, refuse as copyFile, refuse as mkdtemp, refuse as writeFile };
