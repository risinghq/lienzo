import type { ViteDevServer } from "vite";

// Long enough for the watcher to report a write it saw.
const LATE = 100;

// Vite's watcher, chokidar, drops a file's change that lands within 50 ms of
// the one before and never reports it later, so the page would keep the
// earlier text. Takes each file lienzo writes, by absolute path, and reports
// the change itself when the watcher stays quiet after the last write. Vite
// reads a file when it handles the change, so any change heard after the last
// write already carries that write.
//
// The report is for the pages already open. One that loads before it would get
// the module Vite built from the earlier text, so that is dropped at the write.
export function resend({ watcher, environments }: ViteDevServer) {
  const heard = new Map<string, number>();
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();

  watcher.on("change", (file: string) => heard.set(file, performance.now()));

  return (file: string) => {
    for (const { moduleGraph } of Object.values(environments)) moduleGraph.onFileChange(file);

    const wrote = performance.now();
    clearTimeout(waiting.get(file));
    waiting.set(
      file,
      setTimeout(() => {
        waiting.delete(file);
        if ((heard.get(file) ?? -1) < wrote) watcher.emit("change", file);
      }, LATE),
    );
  };
}
