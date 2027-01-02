import type { ViteDevServer } from "vite";

// Long enough for the watcher to report a write it saw.
const LATE = 100;

// What a page sends once it takes changes, with its age in milliseconds.
const HEARING = "lienzo:hearing";

const VITE_CLIENT = /\/vite\/dist\/client\/client\.mjs$/;

// Vite's client ignores a change of a module that has yet to run, so a page
// takes every change only once it has loaded. The age is read as it is sent, so
// the server hears it as late as it heard the request for the page, and the two
// delays cancel. A worker can hold the client too, and has no document.
const SAY_AGE = `
{
  const hot = createHotContext("/@lienzo");
  const sayAge = () => hot.send("${HEARING}", performance.now());

  hot.on("vite:ws:connect", () => {
    const isLoading = globalThis.document && document.readyState !== "complete";
    if (isLoading) addEventListener("load", sayAge, { once: true });
    else sayAge();
  });
}
`;

// The module `id` with what `resend` needs of it, when it is Vite's client.
export const hearing = (id: string, code: string) =>
  VITE_CLIENT.test(id) ? { code: code + SAY_AGE, map: null } : undefined;

// Makes each change of a file reach every page that holds it. `written` takes
// each file lienzo writes, and `reported` each file whose change Vite is about
// to send to the pages, both by absolute path.
//
// Vite's watcher, chokidar, drops a file's change that lands within 50 ms of
// the one before and never reports it later, so the page would keep the
// earlier text. The change is reported here when the watcher stays quiet after
// the last write. Vite reads a file when it handles the change, so any change
// heard after the last write already carries that write.
//
// The report is for the pages already open. One that loads before it would get
// the module Vite built from the earlier text, so that is dropped at the write.
//
// A page that asked for its modules before the report and was still loading at
// it gets neither, so it loads again. One that asked after the write can have
// the earlier text too: the module gets its new address at the report, and the
// browser keeps what the old address answered (reuse.ts).
export function resend({ watcher, environments }: ViteDevServer) {
  const heard = new Map<string, number>();
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();
  let lastReport = -Infinity;

  const isServed = (file: string) =>
    Object.values(environments).some(
      ({ moduleGraph }) => (moduleGraph.getModulesByFile(file)?.size ?? 0) > 0,
    );

  watcher.on("change", (file: string) => void heard.set(file, performance.now()));

  environments.client.hot.on(HEARING, (age: number, page) => {
    const asked = performance.now() - age;
    if (asked < lastReport) page.send({ type: "full-reload", path: "*" });
  });

  return {
    written(file: string) {
      for (const { moduleGraph } of Object.values(environments)) moduleGraph.onFileChange(file);

      const wrote = performance.now();
      clearTimeout(waiting.get(file));

      const timer = setTimeout(() => {
        if ((heard.get(file) ?? -1) < wrote) watcher.emit("change", file);
        waiting.delete(file);
      }, LATE);
      waiting.set(file, timer);
    },

    reported(file: string) {
      if (isServed(file)) lastReport = performance.now();
    },
  };
}
