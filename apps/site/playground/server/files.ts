// The disk of the in-page server: every file by its absolute path.
import path from "path-browserify";

type Content = Uint8Array<ArrayBuffer>;

const held = new Map<string, Content>();
const watchers = new Set<(file: string) => void>();

const missing = (file: string) => Object.assign(new Error(`no file ${file}`), { code: "ENOENT" });

function changed(file: string) {
  for (const watcher of watchers) watcher(file);
}

export const has = (file: string) => held.has(file);

export function readBytes(file: string): Content {
  const content = held.get(file);
  if (!content) throw missing(file);

  return content;
}

export const readText = (file: string) => new TextDecoder().decode(readBytes(file));

export function write(file: string, content: string | Content) {
  held.set(file, typeof content === "string" ? new TextEncoder().encode(content) : content);
  changed(file);
}

export function remove(file: string) {
  if (held.delete(file)) changed(file);
}

// Keeps the disk as it is now, and answers with what puts it back.
export function keepDisk(): () => void {
  const kept = new Map(held);

  return () => {
    for (const file of held.keys()) if (!kept.has(file)) remove(file);
    for (const [file, content] of kept) if (held.get(file) !== content) write(file, content);
  };
}

export const filesUnder = (folder: string) =>
  [...held.keys()].filter((file) => file.startsWith(`${folder}/`));

export const isFolder = (folder: string) => filesUnder(folder).length > 0;

export type Entry = { name: string; isDirectory(): boolean };

export function entriesOf(folder: string): Entry[] {
  const within = `${path.resolve(folder)}/`;
  const isDirectory = new Map<string, boolean>();

  for (const file of filesUnder(path.resolve(folder))) {
    const [name, ...rest] = file.slice(within.length).split("/");
    isDirectory.set(name!, rest.length > 0);
  }

  return [...isDirectory].map(([name, folder]) => ({ name, isDirectory: () => folder }));
}

// Calls `watcher` with the path of each file written or removed.
export const watch = (watcher: (file: string) => void) => void watchers.add(watcher);
