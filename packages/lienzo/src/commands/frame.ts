import path from "node:path";
import { CONFIG, withFrame, type NewFrame } from "../project/config.ts";
import { need, type Command } from "./command.ts";
import { editFile } from "./file.ts";

export const frameAdd: Command = {
  name: "frame.add",
  does: "Adds a frame to lienzo.json, creating the file when the project has none. A frame is a page path at a size, with the steps that act on it first.",
  params: {
    id: "the frame's name, unique in lienzo.json",
    path: "the page path, starting with /",
    steps: "the interactions that run after the page loads, as a JSON array of steps",
  },
  optional: {
    width: "the width in px, 1280 by default",
    height: "the height in px, 800 by default",
  },
  async run(project, params) {
    let steps: unknown;
    try {
      steps = JSON.parse(need(params, "steps"));
    } catch {
      return { ok: false, reason: "steps is not JSON" };
    }
    const frame = {
      id: need(params, "id"),
      path: need(params, "path"),
      steps,
      ...(params.width && { width: Number(params.width) }),
      ...(params.height && { height: Number(params.height) }),
    } as NewFrame;

    // A flow that cannot be replayed to the same pixels twice is not saved.
    // The replay needs the page served, so a project with no dev server is
    // saved on trust and `lienzo snap` is the check.
    if (project.site && Array.isArray(steps) && steps.length > 0) {
      const { replay } = await import("../capture/replay.ts");
      const played = await replay(project.site, {
        steps,
        id: frame.id,
        path: frame.path,
        width: frame.width ?? 1280,
        height: frame.height ?? 800,
      });
      if (!played.ok) return played;
    }

    // An empty object is a config of defaults, so undo of a created file
    // leaves a project that behaves as it did.
    const file = path.join(project.root, CONFIG);
    if (project.staged?.get(file) === undefined && !(await Bun.file(file).exists())) {
      if (project.staged) project.staged.set(file, "{}\n");
      else await Bun.write(file, "{}\n");
    }

    return editFile(project, CONFIG, (source) => withFrame(source, frame));
  },
};
