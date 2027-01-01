import { screenshot, versionShots } from "../media/screenshot.ts";
import type { ReviewData } from "../bridge/protocol.ts";
import type { Project } from "../project/project.ts";
import type { FrameData, Question, Result, SelectionData } from "../protocol.ts";
import { need, type Command } from "./command.ts";
import { addressed } from "./file.ts";

// What only the open canvas knows, asked of it through the dev server.
export function asked(project: Project, name: Question["name"], about?: string): Promise<Result> {
  if (!project.ask) {
    return Promise.resolve({
      ok: false,
      reason: "no dev server serves the project; run lienzo dev",
    });
  }

  return project.ask(name, about);
}

export const selectionGet: Command = {
  name: "selection.get",
  does: "Reads what the person selected on the open canvas: its frame, the location of its element, which of that element's nodes it is, and how many it draws.",
  params: {},

  async run(project) {
    const answer = await asked(project, "selection");
    if (!answer.ok) return answer;

    // The canvas names a node that no element of the source draws by "".
    const selected = answer.data as SelectionData;
    if (selected.at === "") return answer;

    return { ...answer, data: { ...selected, at: await addressed(project, selected.at) } };
  },
};

export const frameList: Command = {
  name: "frame.list",
  does: "Lists the frames of the open canvas: each one's id, page path, page URL, width and height, the theme it shows when it has one of its own, the version it shows when variation.open opened it, the state its data is held in when it has one, and the saved flow it plays when it has one.",
  params: {},
  run: (project) => asked(project, "frames"),
};

export const frameStates: Command = {
  name: "frame.states",
  does: "Opens the page of a frame in every state beside it: with its data still loading, empty and failed, after each flow saved for the page, in the other theme and at the other screen sizes, and a story's sibling stories. The states come from the running page, whose own requests are held, emptied or failed, and which plays the flows' steps; no file changes. Returns the frame that shows each: draw them with frame.screenshot. A page that gets its data on the server has no loading, empty or error state here.",
  params: { frame: "the frame's id, as frame.list or selection.get gives it" },
  beside: true,
  run: async (project, params) => asked(project, "states", need(params, "frame")),
};

export const frameReview: Command = {
  name: "frame.review",
  does: "Measures a frame's page as it is drawn and lists what is almost right: controls side by side of unequal height, items off the edge the others share, one uneven space in a row, corners that do not follow the corner around them, a text size or radius used once beside a common one, and small labels in spaced capitals. Each has its element's location, what was measured, and the style that fixes it where one does. Review a page after you change it.",
  params: { frame: "the frame's id, as frame.list or selection.get gives it" },
  beside: true,

  async run(project, params) {
    const answer = await asked(project, "review", need(params, "frame"));
    if (!answer.ok) return answer;

    const data = await Promise.all(
      (answer.data as ReviewData).map(async (found) =>
        found.at === "" ? found : { ...found, at: await addressed(project, found.at) },
      ),
    );

    return { ...answer, data };
  },
};

export const frameScreenshot: Command = {
  name: "frame.screenshot",
  does: "Draws a frame's page in headless Chrome at the frame's size and writes a PNG; returns its path.",
  params: { frame: "the frame's id, as frame.list or selection.get gives it" },
  beside: true,
  async run(project, params) {
    const id = need(params, "frame");
    const listed = await asked(project, "frames");
    if (!listed.ok) return listed;

    const frame = (listed.data as FrameData[]).find((candidate) => candidate.id === id);
    if (!frame) return { ok: false, reason: `the canvas has no frame "${id}"` };

    const [file] = frame.shows
      ? await versionShots(frame, [frame.shows])
      : [await screenshot(frame)];

    return { ok: true, changed: [], data: { file } };
  },
};
