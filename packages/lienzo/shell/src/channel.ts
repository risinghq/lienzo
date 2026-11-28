import {
  API,
  FILES_CHANGED,
  type FrameData,
  type Question,
  type Result,
  type SelectionData,
} from "../../src/protocol.ts";
import { setRevision } from "./state/edits.ts";
import { frames } from "./state/frames.ts";
import { ask } from "./state/pages.ts";
import { selected } from "./state/selection.ts";

async function selection(): Promise<Result> {
  const target = selected();
  if (!target) return { ok: false, reason: "nothing is selected" };

  const count =
    target.at === "" ? 1 : await ask(target.frame, "count", { at: target.at }).catch(() => 0);
  const data: SelectionData = { ...target, count };

  return { ok: true, changed: [], data };
}

function frameList(): Result {
  const data: FrameData[] = frames.map(({ id, path, width, height }) => ({
    id,
    path,
    url: new URL(path, location.origin).href,
    width,
    height,
  }));

  return { ok: true, changed: [], data };
}

const ANSWERS: Record<Question["name"], () => Result | Promise<Result>> = {
  selection,
  frames: frameList,
};

// Answers what the dev server asks on behalf of a command, such as an agent's
// `selection.get`, and reads the source again when a file it read changes.
// EventSource reconnects by itself after a server restart.
export function listen() {
  const events = new EventSource(`${API}events`);

  events.addEventListener(FILES_CHANGED, () => setRevision((count) => count + 1));

  events.onmessage = async (event: MessageEvent<string>) => {
    const { id, name } = JSON.parse(event.data) as Question;
    const result = await ANSWERS[name]();

    await fetch(`${API}answer`, { method: "POST", body: JSON.stringify({ id, result }) });
  };
}
