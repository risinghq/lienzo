import {
  AGENT_EDITED,
  AGENTS_LISTENING,
  AGENTS_WORKING,
  FILES_CHANGED,
  HISTORY_CHANGED,
  PICTURE_DRAWN,
  PICTURES_REFUSED,
  type AgentEdit,
  type AgentWork,
  type FrameData,
  type FramePicture,
  type Question,
  type Result,
  type SelectionData,
} from "../../src/protocol.ts";
import { events as serverEvents, request } from "./server.ts";
import { hearListening, setWorking, showEdit } from "./state/agents.ts";
import { bumpRevision } from "./state/edits.ts";
import { frames } from "./state/frames.ts";
import { ask } from "./state/bridge.ts";
import { setIsRefused } from "./state/live.ts";
import { canvas, pictureDrawn, streamOpened } from "./state/pictures.ts";
import { selected } from "./state/selection.ts";
import { source } from "./state/source.ts";
import { stepsChanged } from "./state/steps.ts";
import { themeOf } from "./state/tokens.ts";
import { openVariation } from "./state/variations.ts";

const RECONNECT_MS = 2_000;

async function selection(): Promise<Result> {
  const target = selected();
  if (!target) return { ok: false, reason: "nothing is selected" };

  const count =
    target.at === "" ? 1 : await ask(target.frame, "count", { at: target.at }).catch(() => 0);
  const data: SelectionData = { ...target, count };

  return { ok: true, changed: [], data };
}

function frameList(): Result {
  const data: FrameData[] = frames.map(({ id, path, width, height, shows, theme }) => ({
    id,
    path,
    url: new URL(path, location.origin).href,
    width,
    height,
    shows,
    theme: themeOf({ theme }),
  }));

  return { ok: true, changed: [], data };
}

const ANSWERS: Record<Question["name"], (about: string) => Result | Promise<Result>> = {
  selection,
  frames: frameList,
  variation: openVariation,
};

// A canvas that shows mirrors stays off the channel: the server would count it
// as open and ask it what is selected.
export function listen() {
  if (source === "live") connect();
}

function connect() {
  const events = serverEvents(canvas);

  events.addEventListener("open", streamOpened);

  events.addEventListener(PICTURE_DRAWN, ({ data }: MessageEvent<string>) =>
    pictureDrawn(JSON.parse(data) as FramePicture),
  );

  events.addEventListener(PICTURES_REFUSED, () => setIsRefused(true));

  events.addEventListener(FILES_CHANGED, () => void bumpRevision());

  events.addEventListener(HISTORY_CHANGED, stepsChanged);

  events.addEventListener(AGENT_EDITED, ({ data }: MessageEvent<string>) =>
    showEdit(JSON.parse(data) as AgentEdit),
  );

  events.addEventListener(AGENTS_LISTENING, ({ data }: MessageEvent<string>) =>
    hearListening(JSON.parse(data) as string[]),
  );

  events.addEventListener(AGENTS_WORKING, ({ data }: MessageEvent<string>) =>
    setWorking(JSON.parse(data) as AgentWork[]),
  );

  // The browser reconnects a stream that broke, and gives up on one refused.
  events.onerror = () => {
    hearListening([]);
    setWorking([]);
    if (events.readyState === EventSource.CLOSED) setTimeout(connect, RECONNECT_MS);
  };

  events.onmessage = async (event: MessageEvent<string>) => {
    const { id, name, about = "" } = JSON.parse(event.data) as Question;
    const result = await ANSWERS[name](about);

    await request("answer", { method: "POST", body: JSON.stringify({ id, result }) });
  };
}
