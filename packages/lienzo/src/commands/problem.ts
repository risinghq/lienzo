import type { Command } from "./command.ts";

export const problemList: Command = {
  name: "problem.list",
  does: "Lists what went wrong since the dev server started, the last first: errors of the server, and script errors, failed requests and console errors of the pages open on the canvas, each with the page's path. A page's problems leave the list when it loads again without them.",
  params: {},
  reads: true,

  async run({ problems }) {
    if (!problems) return { ok: false, reason: "no dev server runs; start `lienzo dev`" };

    return { ok: true, changed: [], data: problems() };
  },
};
