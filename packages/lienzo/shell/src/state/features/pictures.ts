import { createEffect, createMemo, createRoot, createSignal, createStore } from "solid-js";
import type { FramePicture, PageView } from "../../../../src/protocol.ts";
import { wantPictures } from "../../api.ts";
import { urlOf } from "../../server.ts";
import { frames, type Frame } from "../frames/frames.ts";
import { farFromMiddle, hasSleepers, isLive, isNear, setIsRefused } from "./live.ts";
import { queue } from "../lib/queue.ts";
import { themeOf } from "../source/tokens.ts";

// Names this canvas to the server, which tells it alone of its pictures. Two
// tabs are two canvases.
export const canvas = crypto.randomUUID();

const QUIET_MS = 300;

// The server draws the list it read last, and two requests can arrive in either
// order. So each list waits for the answer to the one before.
const inTurn = queue();
let latest: string[] = [];

// The key the server gave each view, by the view's JSON, and the version of the
// picture of each key: null for a page that did not load.
const [keys, setKeys] = createSignal(new Map<string, string>());
const [versions, setVersions] = createStore<Record<string, string | null>>({});

// When each key was last told of. An answer can arrive after a picture drawn
// later than it.
const heard = new Map<string, number>();

// Counts the times the stream opened. The server forgets a canvas when its
// stream closes.
const [openings, setOpenings] = createSignal(0);

export function viewOf(frame: Frame): PageView {
  const { path, width, height, shows, data, flow } = frame;

  return { path, width, height, shows, theme: themeOf(frame), data, flow };
}

const nameOf = (frame: Frame) => JSON.stringify(viewOf(frame));

// The address of the picture of a frame's page: null when the page did not
// load, and undefined until the server has said.
export function pictureOf(frame: Frame): string | null | undefined {
  const key = keys().get(nameOf(frame));
  const version = key === undefined ? undefined : versions[key];

  return version ? urlOf(`frame/${key}?${version}`) : version;
}

// A server that refused pictures may have been restarted, so it is asked again.
export function streamOpened() {
  setIsRefused(false);
  setOpenings((count) => count + 1);
}

export function pictureDrawn({ key, version }: FramePicture) {
  heard.set(key, performance.now());
  setVersions((draft) => {
    draft[key] = version;
  });
}

// What the site's pages keep in this browser, without what the canvas does.
export const siteStorage = () =>
  Object.fromEntries(Object.entries(localStorage).filter(([name]) => !name.startsWith("lienzo.")));

function ask(views: string[]) {
  latest = views;
  // A newer list may have come while this one waited.
  void inTurn(async () => {
    if (views === latest) await want(views);
  });
}

async function want(views: string[]) {
  const wanted = views.map((view) => JSON.parse(view) as PageView);
  const askedAt = performance.now();
  // One that fails is sent again when the stream is back.
  const answer = await wantPictures({ canvas, views: wanted, storage: siteStorage() }).catch(
    () => [],
  );
  if (!Array.isArray(answer)) return setIsRefused(true);

  setVersions((draft) => {
    for (const { key, version } of answer) {
      const isOlder = (heard.get(key) ?? -Infinity) > askedAt;
      if (version !== null && !isOlder) draft[key] = version;
    }
  });
  setKeys(
    (before) => new Map([...before, ...answer.map(({ key }, at) => [views[at]!, key] as const)]),
  );
}

// The views to have pictures of, once each: first those of the frames without a
// page, from the middle of the screen out. A frame that runs needs one ready
// for when it stops, and one far from the view needs none until it comes near.
function wantedViews(): string[] {
  if (!hasSleepers()) return [];

  const rank = (frame: Frame) => (isLive(frame.id) ? 1e9 : 0) + farFromMiddle(frame);
  const ordered = frames
    .filter((frame) => isLive(frame.id) || isNear(frame))
    .toSorted((one, other) => rank(one) - rank(other));

  return [...new Set(ordered.map(nameOf))];
}

createRoot(() => {
  const views = createMemo(wantedViews, {
    equals: (one, other) => one.join() === other.join(),
  });
  let hasAsked = false;

  const wanted = () => ({ now: views(), opening: openings() });
  createEffect(wanted, ({ now }) => {
    if (now.length === 0 && !hasAsked) return;

    hasAsked = true;
    const quiet = setTimeout(() => ask(now), QUIET_MS);

    return () => clearTimeout(quiet);
  });
});
