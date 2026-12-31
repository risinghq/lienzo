import { mkdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { CONFIG, withFrame, withoutFrame, type NewFrame } from "../project/config.ts";
import type { Project } from "../project/project.ts";
import { loadConfig, settingsFile, settingsText } from "../project/settings.ts";
import { step, type Step } from "../project/step.ts";
import type { FlowData, Result } from "../protocol.ts";
import { parseAddress } from "../source/location.ts";
import type { Patch } from "../source/patch.ts";
import { need, type Command } from "./command.ts";
import { addressed, editFile } from "./file.ts";

// Changes the project's settings where they are. The repository's own file is
// an edit like any other. Lienzo's own is outside the repository, so it is
// neither staged nor undone.
async function changeSettings(project: Project, patch: (text: string) => Patch): Promise<Result> {
  const settings = await settingsFile(project.root);
  if (settings.committed) return editFile(project, CONFIG, patch);

  if (project.staged) {
    return { ok: false, reason: "a frame kept outside the repository cannot be in a transaction" };
  }

  const patched = patch(await settingsText(settings));
  if (!patched.ok) return patched;

  await mkdir(path.dirname(settings.file), { recursive: true });
  await Bun.write(settings.file, patched.code);

  return { ok: true, changed: [] };
}

// The steps with each element named as `ids` says. The dev server's pages mark
// elements with ids. A saved flow names places instead, since it replays on
// builds and in fresh checkouts, which know no ids.
function withAddresses(project: Project, steps: Step[], ids: boolean): Promise<Step[]> {
  return Promise.all(
    steps.map(async (one) => {
      if ("key" in parseAddress(one.at) === ids) return one;

      return { ...one, at: await addressed({ ...project, ids }, one.at) };
    }),
  );
}

// The steps as the dev server's pages find them. A place that holds no element
// any more stays as it is, and the page then goes by what the element said.
function forPages(project: Project, steps: Step[]): Promise<Step[]> {
  return Promise.all(
    steps.map(async (one) => {
      const [found] = await withAddresses(project, [one], true).catch(() => [one]);

      return found!;
    }),
  );
}

export const flowList: Command = {
  name: "flow.list",
  does: "Lists the project's saved flows: the frames of its settings that have steps, each with its page path, size and steps.",
  params: {},
  reads: true,
  async run(project) {
    const { frames } = await loadConfig(project.root);
    const flows = frames.filter(({ steps }) => steps.length > 0);
    const data: FlowData[] = await Promise.all(
      flows.map(async ({ id, path, width, height, steps }) => ({
        ...{ id, path, width, height },
        steps: await forPages(project, steps),
      })),
    );

    return { ok: true, changed: [], data };
  },
};

export const frameAdd: Command = {
  name: "frame.add",
  title: ({ id }) => `Add frame ${id}`,
  does: "Adds a frame to the project's settings: the repository's lienzo.json when it has one, else lienzo's own file outside the repository. A frame is a page path at a size, with the steps that act on it first.",
  params: {
    id: "the frame's name, unique in the project",
    path: "the page path, starting with /",
    steps: "the interactions that run after the page loads, as a JSON array of steps",
  },
  optional: {
    width: "the width in px, 1280 by default",
    height: "the height in px, 800 by default",
  },
  async run(project, params) {
    let given: unknown;
    try {
      given = JSON.parse(need(params, "steps"));
    } catch {
      return { ok: false, reason: "steps is not JSON" };
    }
    // Steps of another shape are refused with the frame, which says why.
    const read = z.array(step).safeParse(given);
    const steps = read.success ? await withAddresses(project, read.data, false) : given;
    const frame = {
      id: need(params, "id"),
      path: need(params, "path"),
      steps,
      ...(params.width && { width: Number(params.width) }),
      ...(params.height && { height: Number(params.height) }),
    } as NewFrame;

    // Refused before the replay, which takes seconds. In a transaction, an
    // earlier call may have changed the settings this would read.
    if (!project.staged) {
      const wanted = withFrame(await settingsText(await settingsFile(project.root)), frame);
      if (!wanted.ok) return wanted;
    }

    // A flow that cannot be replayed to the same pixels twice is not saved.
    // The replay needs the page served, so a project with no dev server is
    // saved on trust and `lienzo snap` is the check.
    if (project.site && read.success && read.data.length > 0) {
      const { replay } = await import("../capture/replay.ts");
      const played = await replay(project.site, {
        steps: await withAddresses(project, read.data, true),
        id: frame.id,
        path: frame.path,
        width: frame.width ?? 1280,
        height: frame.height ?? 800,
      });
      if (!played.ok) return played;
    }

    return changeSettings(project, (text) => withFrame(text, frame));
  },
};

export const frameRemove: Command = {
  name: "frame.remove",
  title: ({ id }) => `Remove frame ${id}`,
  does: "Removes a frame that frame.add saved.",
  params: { id: "the frame's name" },
  run: async (project, params) => {
    const id = need(params, "id");

    return changeSettings(project, (text) => withoutFrame(text, id));
  },
};
