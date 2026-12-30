import { watch, type FSWatcher } from "node:fs";
import path from "node:path";
import { sourceFiles } from "../project/files.ts";
import { filesOf } from "../project/snapshot.ts";

// How long the project stays quiet before a change counts. A dev server has
// then seen the write too, so a page loaded afterwards shows it.
const QUIET_MS = 300;

async function foldersOf(root: string): Promise<Set<string>> {
  const files = (await filesOf(root)) ?? (await sourceFiles(root, ""));

  return new Set([root, ...files.map((file) => path.dirname(path.join(root, file)))]);
}

// Calls `changed` once the project is quiet after a write in one of its
// folders, whoever made it. It watches folders and not files, so it sees new
// files, and only those that hold files of the project, so it leaves out
// `node_modules` and what a build writes. A file git ignores beside the
// project's own also counts: the caller finds that nothing of its own differs.
export function followProject(root: string, changed: () => void) {
  const followed = new Map<string, FSWatcher>();
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let isClosed = false;

  function drop(folder: string) {
    followed.get(folder)?.close();
    followed.delete(folder);
  }

  function follow(folder: string) {
    if (followed.has(folder)) return;

    try {
      const watcher = watch(folder, settle);
      watcher.on("error", () => drop(folder));
      watcher.unref();
      followed.set(folder, watcher);
    } catch {
      // Gone since it was listed, which its parent also reports.
    }
  }

  async function followAll() {
    const folders = await foldersOf(root);
    if (isClosed) return;

    for (const folder of followed.keys()) if (!folders.has(folder)) drop(folder);
    for (const folder of folders) follow(folder);
  }

  function settle() {
    clearTimeout(quiet);
    quiet = setTimeout(() => void followAll().finally(changed), QUIET_MS);
  }

  void followAll();

  return function close() {
    isClosed = true;
    clearTimeout(quiet);
    for (const folder of [...followed.keys()]) drop(folder);
  };
}
