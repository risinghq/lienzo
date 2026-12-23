import { batch } from "solid-js";
import { createStore } from "solid-js/store";
import type { PageVariation } from "../../../src/bridge/protocol.ts";
import { baseOf, type Result, type ShownVersion, type VersionData } from "../../../src/protocol.ts";
import { tell } from "./bridge.ts";
import { frames, openBeside, openedFrom, removeFrames, setShows, type Frame } from "./frames.ts";
import { addNote, unresolved } from "./notes.ts";
import { setNotice } from "./notice.ts";
import { setPanel } from "./panel.ts";
import { selected } from "./selection.ts";
import { STILL_BELOW_ZOOM } from "./tier.ts";
import { fitFrames } from "./view.ts";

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

// The version the origin shows when the versions are compared.
const baseIn = (versions: PageVariation["versions"]) => baseOf(versions.map(({ name }) => name))!;

// Shows a version in the frame itself, in place of the one it shows.
export const pick = (frame: Frame, version: ShownVersion) => show(frame.id, version);

// Opens a frame for each version beside the origin, which shows the base one.
// Frames already open stay, and those of versions the page lost go.
export function compare(origin: Frame, { name, versions }: PageVariation): VersionData[] {
  const base = baseIn(versions);
  const others = versions.filter((version) => version.name !== base);
  const open = openedFrom(origin.id);
  const isOf = (version: string) => (frame: Frame) =>
    frame.shows?.variation === name && frame.shows.version === version;
  const unopened = others.filter((version) => !open.some(isOf(version.name)));

  batch(() => {
    const stale = open.filter((frame) => !others.some((version) => isOf(version.name)(frame)));
    removeFrames(stale.map(({ id }) => id));
    show(origin.id, { variation: name, version: base });

    for (const version of unopened) openBeside(origin, { variation: name, version: version.name });
  });

  const compared = [origin, ...openedFrom(origin.id)];

  // Asked again with nothing to open, it leaves the view where the person put
  // it. A still page would not play what the versions do.
  if (unopened.length > 0) {
    const ids = compared.map(({ id }) => id);
    queueMicrotask(() => fitFrames(ids, STILL_BELOW_ZOOM));
  }

  return compared.map((frame) => ({
    version: frame === origin ? base : frame.shows!.version,
    frame: frame.id,
  }));
}

export function closeVersions(origin: string) {
  removeFrames(openedFrom(origin).map(({ id }) => id));
  show(origin, undefined);
}

const keepText = ({ variation, version }: ShownVersion) =>
  `Keep the version "${version}" of "${variation}". Remove the other versions and what only they used, and take the data-lienzo-variation, data-lienzo-version and hidden attributes off the one that stays.`;

// Whether an agent already has a note to keep the version.
export const isKept = (shows: ShownVersion) =>
  unresolved().some(({ thread }) => thread[0]?.text === keepText(shows));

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

  const result = await addNote([{ frame: frame.id, ...version.ref }], keepText(shows));
  if (!result.ok) return;

  const origin = frames.find(({ id }) => id === frame.of) ?? frame;
  batch(() => {
    const group = openedFrom(frame.of ?? frame.id).filter(({ id }) => id !== origin.id);
    removeFrames(group.map(({ id }) => id));
    show(origin.id, shows);
    setPanel("notes");
  });
}

const drawing = (name: string) =>
  frames.filter(({ id }) => (variationIn(id, name)?.versions.length ?? 0) > 1);

// The frame to compare the variation in: the one it is compared in already,
// else the selected one if it draws it, else the first that does.
function originOf(name: string): Frame | undefined {
  // A version whose origin the person removed stands on its own.
  const origins = drawing(name).filter(({ of }) => !frames.some(({ id }) => id === of));
  const comparing = ({ id }: Frame) =>
    openedFrom(id).some(({ shows }) => shows?.variation === name);
  const current = selected()?.frame;

  return origins.find(comparing) ?? origins.find(({ id }) => id === current) ?? origins[0];
}

// An agent asks right after it writes the source, before the pages have it. They
// draw it one after another, and the origin is not to depend on which is first.
async function settled(name: string): Promise<Frame | undefined> {
  let last = "";
  let since = performance.now();

  for (const end = since + LONGEST_MS; performance.now() < end;) {
    const now = JSON.stringify(drawing(name).map(({ id }) => [id, variationIn(id, name)]));
    if (now !== last) {
      last = now;
      since = performance.now();
    }
    const origin = originOf(name);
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
  const data = compare(origin, variation);
  setNotice(`${data.length} versions of ${name} are open to compare.`);

  return { ok: true, changed: [], data };
}
