import { batch } from "solid-js";
import { createStore } from "solid-js/store";
import type { PageVariation } from "../../../src/bridge/protocol.ts";
import {
  ORIGINAL,
  type Result,
  type ShownVersion,
  type VersionData,
} from "../../../src/protocol.ts";
import { tell } from "./bridge.ts";
import { frames, openBeside, openedFrom, removeFrames, setShows, type Frame } from "./frames.ts";
import { addNote } from "./notes.ts";
import { setNotice } from "./notice.ts";
import { setPanel } from "./panel.ts";
import { selected } from "./selection.ts";

// How long to wait for a page to draw what an agent just wrote, less than the
// server waits for the canvas; and how long what it draws must hold still.
const LONGEST_MS = 4_000;
const STILL_MS = 400;
const STEP_MS = 50;

// The variations each frame's page holds, as its bridge tells them.
const [drawn, setDrawn] = createStore<Record<string, PageVariation[]>>({});

export { setDrawn };

export const variationsOf = (frame: string) => drawn[frame] ?? [];

export function forgetDrawn(frame: string) {
  setDrawn(frame, undefined!);
}

const variationIn = (frame: string, name: string) =>
  variationsOf(frame).find((variation) => variation.name === name);

// Whether the frame's page holds the version the frame is to show.
export const drawsShown = ({ id, shows }: Frame) =>
  shows !== undefined &&
  !!variationIn(id, shows.variation)?.versions.some(({ name }) => name === shows.version);

function show(frame: string, version: ShownVersion | undefined) {
  setShows(frame, version);
  tell(frame, "show", { version: version ?? null, reveal: version !== undefined });
}

// Opens a frame for each version beside the origin, which shows the original.
// Frames already open stay, and those of versions the page lost go.
export function compare(origin: Frame, { name, versions }: PageVariation): VersionData[] {
  const others = versions.filter((version) => version.name !== ORIGINAL);
  const open = openedFrom(origin.id);
  const isOf = (version: string) => (frame: Frame) =>
    frame.shows?.variation === name && frame.shows.version === version;

  batch(() => {
    const stale = open.filter((frame) => !others.some((version) => isOf(version.name)(frame)));
    removeFrames(stale.map(({ id }) => id));
    show(origin.id, { variation: name, version: ORIGINAL });

    for (const version of others) {
      if (!open.some(isOf(version.name))) {
        openBeside(origin, { variation: name, version: version.name });
      }
    }
  });

  return [origin, ...openedFrom(origin.id)].map((frame) => ({
    version: frame === origin ? ORIGINAL : frame.shows!.version,
    frame: frame.id,
  }));
}

export function closeVersions(origin: string) {
  removeFrames(openedFrom(origin).map(({ id }) => id));
  show(origin, undefined);
}

// Leaves a note for an agent to make the version the only one. Until it does,
// the frame the versions were opened from shows the kept one.
export async function keep(frame: Frame) {
  const shows = frame.shows && { ...frame.shows };
  const version =
    shows &&
    variationIn(frame.id, shows.variation)?.versions.find(({ name }) => name === shows.version);
  if (!version) {
    setNotice("The page no longer draws this version.");
    return;
  }

  const result = await addNote(
    [{ frame: frame.id, ...version.ref }],
    `Keep the version "${shows.version}" of "${shows.variation}". Remove the other versions and what only they used, and take the data-lienzo-variation, data-lienzo-version and hidden attributes off the one that stays.`,
  );
  if (!result.ok) return;

  const origin = frames.find(({ id }) => id === frame.of) ?? frame;
  batch(() => {
    const group = openedFrom(frame.of ?? frame.id).filter(({ id }) => id !== origin.id);
    removeFrames(group.map(({ id }) => id));
    show(origin.id, shows);
    setPanel("notes");
  });
}

// The frame to compare the variation in: the selected one if it draws it, else
// the first that does. A frame opened to show a version stands for its origin.
function originOf(name: string): Frame | undefined {
  const current = selected()?.frame;
  const drawing = frames.filter(({ id }) => (variationIn(id, name)?.versions.length ?? 0) > 1);
  const found = drawing.find(({ id }) => id === current) ?? drawing[0];

  return drawing.find(({ id }) => id === found?.of) ?? found;
}

// An agent asks right after it writes the source, before the page has it.
async function settled(name: string): Promise<Frame | undefined> {
  let last = "";
  let since = performance.now();

  for (const end = since + LONGEST_MS; performance.now() < end;) {
    const origin = originOf(name);
    const now = origin ? JSON.stringify(variationIn(origin.id, name)) : "";
    if (now !== last) {
      last = now;
      since = performance.now();
    }
    if (origin && performance.now() - since >= STILL_MS) return origin;

    await new Promise((resolve) => setTimeout(resolve, STEP_MS));
  }

  return originOf(name);
}

export async function openVariation(name: string): Promise<Result> {
  const origin = await settled(name);
  if (!origin) {
    return {
      ok: false,
      reason: `no frame on the canvas draws two versions of "${name}"; check the attributes, and that a frame shows the page`,
    };
  }

  const variation = variationIn(origin.id, name)!;
  if (!variation.versions.some((version) => version.name === ORIGINAL)) {
    return { ok: false, reason: `no version of "${name}" is named "${ORIGINAL}"` };
  }

  const data = compare(origin, variation);
  setNotice(`${data.length} versions of ${name} are open to compare.`);

  return { ok: true, changed: [], data };
}
