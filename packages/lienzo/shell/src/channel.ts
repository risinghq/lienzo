import {
  AGENT_EDITED,
  AGENTS_LISTENING,
  AGENTS_WORKING,
  FILES_CHANGED,
  HISTORY_CHANGED,
  PEOPLE,
  PERSON,
  PICTURE_DRAWN,
  PICTURES_REFUSED,
  PROBLEMS,
  type AgentEdit,
  type AgentWork,
  type FrameData,
  type FramePicture,
  type Person,
  type Problem,
  type Question,
  type Result,
  type SelectionData,
} from "../../src/protocol.ts";
import { events as serverEvents, request } from "./server.ts";
import { hearListening, setWorking, showEdit } from "./state/features/agents.ts";
import { bumpRevision } from "./state/source/edits.ts";
import { frames } from "./state/frames/frames.ts";
import { ask } from "./state/frames/bridge.ts";
import { setIsRefused } from "./state/features/live.ts";
import { introduce, setOthers, setPerson } from "./state/features/people.ts";
import { canvas, pictureDrawn, streamOpened } from "./state/features/pictures.ts";
import { setProblems } from "./state/link/problems.ts";
import { reviewFrame } from "./state/source/review.ts";
import { selected } from "./state/frames/selection.ts";
import { source } from "./state/link/source.ts";
import { openStates } from "./state/features/states.ts";
import { stepsChanged } from "./state/features/steps.ts";
import { themeOf } from "./state/source/tokens.ts";
import { openVariation } from "./state/source/variations.ts";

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
  const data: FrameData[] = frames.map(({ id, path, width, height, shows, theme, data, flow }) => ({
    id,
    path,
    url: new URL(path, location.origin).href,
    width,
    height,
    shows,
    theme: themeOf({ theme }),
    data,
    flow,
  }));

  return { ok: true, changed: [], data };
}

const ANSWERS: Record<Question["name"], (about: string) => Result | Promise<Result>> = {
  selection,
  frames: frameList,
  variation: openVariation,
  states: openStates,
  review: reviewFrame,
};

const isViewer = source === "snapshot";

// A viewer hears only of the other people: the server would ask a canvas that
// hears it all what is selected.
export function listen() {
  const events = serverEvents(canvas, isViewer);
  hearPeople(events);
  if (!isViewer) hearProject(events);

  // The browser reconnects a stream that broke, and gives up on one refused.
  events.addEventListener("error", () => {
    if (events.readyState === EventSource.CLOSED) setTimeout(listen, RECONNECT_MS);
  });
}

function hearPeople(events: EventSource) {
  events.addEventListener("open", introduce);

  events.addEventListener(PEOPLE, ({ data }: MessageEvent<string>) =>
    setOthers(JSON.parse(data) as Person[]),
  );

  events.addEventListener(PERSON, ({ data }: MessageEvent<string>) =>
    setPerson(JSON.parse(data) as Person),
  );

  events.addEventListener("error", () => setOthers([]));
}

let isBroken = false;

// Files may have changed while the stream was down.
function connected() {
  streamOpened();
  if (isBroken) {
    bumpRevision();
    stepsChanged();
  }
  isBroken = false;
}

function lost() {
  isBroken = true;
  hearListening([]);
  setWorking([]);
}

function hearProject(events: EventSource) {
  events.addEventListener("open", connected);
  events.addEventListener("error", lost);

  events.addEventListener(PICTURE_DRAWN, ({ data }: MessageEvent<string>) =>
    pictureDrawn(JSON.parse(data) as FramePicture),
  );

  events.addEventListener(PICTURES_REFUSED, () => setIsRefused(true));

  events.addEventListener(FILES_CHANGED, () => void bumpRevision());

  events.addEventListener(HISTORY_CHANGED, stepsChanged);

  events.addEventListener(PROBLEMS, ({ data }: MessageEvent<string>) =>
    setProblems(JSON.parse(data) as Problem[]),
  );

  events.addEventListener(AGENT_EDITED, ({ data }: MessageEvent<string>) =>
    showEdit(JSON.parse(data) as AgentEdit),
  );

  events.addEventListener(AGENTS_LISTENING, ({ data }: MessageEvent<string>) =>
    hearListening(JSON.parse(data) as string[]),
  );

  events.addEventListener(AGENTS_WORKING, ({ data }: MessageEvent<string>) =>
    setWorking(JSON.parse(data) as AgentWork[]),
  );

  events.onmessage = async (event: MessageEvent<string>) => {
    const { id, name, about = "" } = JSON.parse(event.data) as Question;
    const result = await ANSWERS[name](about);

    await request("answer", { method: "POST", body: JSON.stringify({ id, result }) });
  };
}
