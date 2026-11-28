import { watch, type FSWatcher } from "node:fs";

// How long a file stays quiet before the canvas hears it changed. A save can
// write a file in more than one step.
const QUIET = 50;

// Follows the files the commands read, by absolute path, and calls `changed`
// once they settle after a write, whoever made it. The page cannot tell the
// canvas: Vite leaves a stylesheet alone when its text is what the page holds,
// and its watcher drops a write that lands right after another.
export function sources(changed: () => void) {
  const followed = new Map<string, FSWatcher>();
  let quiet: ReturnType<typeof setTimeout> | undefined;

  function settle() {
    clearTimeout(quiet);
    quiet = setTimeout(changed, QUIET);
  }

  function forget(file: string) {
    followed.get(file)?.close();
    followed.delete(file);
  }

  function follow(file: string) {
    if (followed.has(file)) return;

    // A save that replaces the file leaves the watcher on the old one. The
    // read the change prompts follows the new one.
    let watcher: FSWatcher;
    try {
      watcher = watch(file, (event) => {
        if (event === "rename") forget(file);
        settle();
      });
    } catch {
      // Gone since the command read it. Its next read follows it again.
      return;
    }
    watcher.on("error", () => forget(file));
    watcher.unref();
    followed.set(file, watcher);
  }

  return { follow };
}
