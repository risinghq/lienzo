import type { DevEnvironment, Plugin } from "vite";

type Building = Map<string, { request: Promise<unknown> }>;

// The modules Vite builds now, by address. Vite has no public name for them.
const building = (environment: DevEnvironment) =>
  (environment as unknown as { _pendingRequests?: Building })._pendingRequests;

// Holds the report of a change until the builds of that file from the text
// before it are done.
//
// React's plugin has each module import itself, at the time of its last change.
// A build that is still running at the next change would import the newer
// module, so the page would run that one first, the older one last, and keep
// the older.
export const settle: Plugin = {
  name: "lienzo:settle",
  apply: "serve",

  hotUpdate: {
    order: "pre",
    async handler({ modules }) {
      const builds = modules.map(({ url }) => building(this.environment)?.get(url)?.request);
      await Promise.allSettled(builds);
    },
  },
};
