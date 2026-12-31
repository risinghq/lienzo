import type { DataKind, PageRequests, Result, StateFrame } from "../../../src/protocol.ts";
import { ask } from "./bridge.ts";
import { changeFrames, frames, type Frame } from "./frames.ts";
import { openBlock, place, type NewFrame } from "./frame-layout.ts";
import { setNotice } from "./notice.ts";
import { SCREENS } from "./screens.ts";
import { selectedFrames, selectFrames } from "./selection.ts";
import { stories, storyAt, storyPath } from "./stories.ts";
import { fitFrames } from "./view.ts";

// How long a page may take to say what it asked for, less than the server waits
// for the canvas.
const LONGEST_MS = 4_000;

// The widths to see a page at. A desktop is a laptop with more room.
const WIDTHS = SCREENS.filter(({ name }) => name !== "Desktop").map(({ width }) => width);

// A component can have more stories than fit on a screen.
const MOST_STORIES = 6;

export const DATA_NAMES: Record<DataKind, string> = {
  loading: "Loading",
  empty: "Empty",
  error: "Error",
};

const NONE: PageRequests = { of: [], hasLists: false };

async function requestsOf({ id, data }: Frame): Promise<PageRequests> {
  if (data) return { of: [...data.of], hasLists: true };

  const late = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("the page did not answer")), LONGEST_MS),
  );

  return Promise.race([ask(id, "requests", {}), late]);
}

const kindsFor = ({ of, hasLists }: PageRequests): DataKind[] => {
  if (of.length === 0) return [];

  return hasLists ? ["loading", "empty", "error"] : ["loading", "error"];
};

const isSystemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

const isDark = ({ theme }: Pick<Frame, "theme">) =>
  theme === undefined ? isSystemDark() : theme === "dark";

const heightOf = (width: number) => (width < 600 ? 844 : 800);

function siblingsOf(path: string): string[] {
  const story = storyAt(path);
  if (!story) return [];

  return stories()
    .filter(({ title, id }) => title === story.title && id !== story.id)
    .slice(0, MOST_STORIES)
    .map(({ id }) => storyPath(id));
}

// The same page in each state of its data, and a story's sibling stories.
function statesOf(origin: Frame, requests: PageRequests): NewFrame[] {
  const { path, width, height, theme } = origin;
  const held = kindsFor(requests).map((as) => ({
    ...{ path, width, height, theme },
    data: { as, of: requests.of },
  }));
  const siblings = siblingsOf(path).map((sibling) => ({ path: sibling, width, height, theme }));

  return [...held, ...siblings];
}

// The page as it is in the other theme, and at the other sizes.
function looksOf({ path, width, height, theme }: Frame): NewFrame[] {
  const other = isDark({ theme }) ? "light" : "dark";
  const nearest = WIDTHS.toSorted((a, b) => Math.abs(a - width) - Math.abs(b - width))[0];
  const sizes = WIDTHS.filter((screen) => screen !== nearest);

  return [
    { path, width, height, theme: other },
    ...sizes.map((screen) => ({ path, width: screen, height: heightOf(screen), theme })),
  ];
}

const viewOf = ({ path, width, theme, data }: NewFrame) =>
  JSON.stringify([path, width, theme, data?.as]);

// Frames of the page on the canvas that show the view already. One that shows a
// version of an element is not the page as it is.
const isOpen = (view: NewFrame) =>
  frames.some((frame) => !frame.shows && viewOf(frame) === viewOf(view));

const nameOf = ({ path, width, theme, data }: Frame, origin: Frame) => {
  if (data) return data.as;
  if (path !== origin.path) return storyAt(path)?.name ?? path;
  if (theme !== origin.theme) return theme ?? "system theme";

  return `${width} px wide`;
};

function open(origin: Frame, requests: PageRequests): StateFrame[] {
  const states = statesOf(origin, requests);
  const looks = looksOf(origin);
  const rows = [states, looks].map((row) => row.filter((view) => !isOpen(view)));

  if (rows.some((row) => row.length > 0)) {
    changeFrames((list) => openBlock(list, origin.id, rows));
  }

  const wanted = new Set([...states, ...looks].map(viewOf));
  const shown = frames.filter(
    (frame) => frame.id !== origin.id && !frame.shows && wanted.has(viewOf(frame)),
  );

  const ids = [origin.id, ...shown.map(({ id }) => id)];
  selectFrames(ids);
  queueMicrotask(() => fitFrames(ids, 0));

  return shown.map((frame) => ({ frame: frame.id, state: nameOf(frame, origin) }));
}

const NO_DATA =
  "The page asks for no data in the browser, so it has no loading, empty or error state to open.";

export async function openStates(id: string): Promise<Result> {
  const origin = frames.find((frame) => frame.id === id);
  if (!origin) return { ok: false, reason: `the canvas has no frame "${id}"` };
  if (origin.data) {
    return { ok: false, reason: `frame "${id}" shows a state already; name the one it came from` };
  }

  setNotice("Opening the states of the page…");
  const requests = await requestsOf(origin).catch(() => undefined);
  if (!requests) {
    const reason = "The page is still loading. Try again when it is ready.";
    setNotice(reason);
    return { ok: false, reason };
  }

  const data = open(origin, requests);
  setNotice(requests.of.length > 0 ? undefined : NO_DATA);

  return { ok: true, changed: [], data };
}

export const canOpenStates = () => {
  const chosen = selectedFrames();

  return chosen.length === 1 && frames.some(({ id, data }) => id === chosen[0] && !data);
};

export const openSelectedStates = () => openStates(selectedFrames()[0]!);

// Holds the data of frames in a state, or shows them as they are again.
export async function setData(ids: string[], as: DataKind | undefined) {
  const chosen = frames.filter(({ id }) => ids.includes(id));
  const asked = await Promise.all(
    chosen.map(async (frame) => ({
      id: frame.id,
      requests: as ? await requestsOf(frame).catch(() => NONE) : NONE,
    })),
  );

  const able = asked.filter(({ requests }) => !as || requests.of.length > 0);
  if (able.length === 0) return setNotice(NO_DATA);

  changeFrames((list) =>
    place(
      list,
      able.map(({ id, requests }) => ({ id, data: as && { as, of: requests.of } })),
    ),
  );
}
