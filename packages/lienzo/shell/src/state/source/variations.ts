import type { PageVariation } from "../../../../src/bridge/protocol.ts";
import {
  baseOf,
  type Result,
  type ShownVersion,
  type VersionData,
} from "../../../../src/protocol.ts";
import { apply } from "./edits.ts";
import {
  changeFrames,
  dropFrames,
  followEdit,
  frames,
  openedFrom,
  setShows,
  type Frame,
} from "../frames/frames.ts";
import { openBeside, place } from "../frames/frame-layout.ts";
import { offerRestore, setNotice } from "../link/notice.ts";
import { selected } from "../frames/selection.ts";
import { STILL_BELOW_ZOOM } from "../frames/tier.ts";
import { perFrame } from "../lib/told.ts";
import { fitFrames } from "../frames/view.ts";

// How long to wait for a page to draw what an agent just wrote, less than the
// server waits for the canvas; and how long what it draws must hold still.
const LONGEST_MS = 4_000;
const STILL_MS = 400;
const STEP_MS = 50;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The variations each frame's page holds, as its bridge tells them.
const [drawnIn, setDrawn] = perFrame<PageVariation[]>();

export { setDrawn };

export const variationsOf = (frame: string) => drawnIn(frame) ?? [];

const idsOf = (list: Frame[]) => list.map(({ id }) => id);

const variationIn = (frame: string, name: string) =>
  variationsOf(frame).find((variation) => variation.name === name);

// Whether the frame's page holds the version the frame is to show.
export const drawsShown = ({ id, shows }: Frame) =>
  shows !== undefined &&
  !!variationIn(id, shows.variation)?.versions.some(({ name }) => name === shows.version);

// The version the origin shows when the versions are compared.
const baseIn = (versions: PageVariation["versions"]) => baseOf(versions.map(({ name }) => name))!;

// Shows a version in the frame itself, in place of the one it shows. The page
// hears it through FrameView's effect on `shows`, so undo and redo reach it.
export const pick = (frame: Frame, version: ShownVersion) => setShows(frame.id, version);

// Opens a frame for each version beside the origin, which shows the base one.
// Frames already open stay, and those of versions the page lost go.
export function compare(origin: Frame, { name, versions }: PageVariation): VersionData[] {
  const base = baseIn(versions);
  const others = versions.filter((version) => version.name !== base);
  const open = openedFrom(origin.id);
  const isOf = (version: string) => (frame: Frame) =>
    frame.shows?.variation === name && frame.shows.version === version;
  const unopened = others.filter((version) => !open.some(isOf(version.name)));

  const stale = open.filter((frame) => !others.some((version) => isOf(version.name)(frame)));
  const opened = unopened.map((version) => ({ variation: name, version: version.name }));

  // The opens, removals and the shown version are one step: one undo puts
  // back the canvas as it was.
  changeFrames((list) => {
    dropFrames(list, idsOf(stale));
    place(list, [{ id: origin.id, shows: { variation: name, version: base } }]);
    openBeside(list, origin.id, opened);
  });

  const compared = [origin, ...openedFrom(origin.id)];

  // Asked again with nothing to open, it leaves the view where the person put
  // it. A still page would not play what the versions do.
  if (unopened.length > 0) {
    const ids = idsOf(compared);
    queueMicrotask(() => fitFrames(ids, STILL_BELOW_ZOOM));
  }

  return compared.map((frame) => ({
    version: frame === origin ? base : frame.shows!.version,
    frame: frame.id,
  }));
}

export function closeVersions(origin: string) {
  const open = idsOf(openedFrom(origin));
  changeFrames((list) => {
    dropFrames(list, open);
    place(list, [{ id: origin, shows: undefined }]);
  });
}

// Makes the version the frame shows the only one in the source. The frame the
// versions were opened from then shows the page as it is.
export async function keep(frame: Frame) {
  const shows = frame.shows && { ...frame.shows };
  const versions = shows ? (variationIn(frame.id, shows.variation)?.versions ?? []) : [];
  const kept = versions.find(({ name }) => name === shows?.version);
  if (!shows || !kept) {
    setNotice("The page no longer draws this version.");
    return;
  }

  const result = await apply("variation.keep", { at: kept.ref.at, version: kept.name });
  if (!result.ok) return;
  offerRestore(`Kept ${kept.name} and removed the other versions.`);

  const origin = frames.find(({ id }) => id === frame.of) ?? frame;
  const group = openedFrom(frame.of ?? frame.id).filter(({ id }) => id !== origin.id);
  const others = idsOf(group);
  followEdit((list) => {
    dropFrames(list, others);
    place(list, [{ id: origin.id, shows }]);
  });

  // Until the page has the edit, a frame with no version to show would go back
  // to the original.
  const isDrawn = () => variationIn(origin.id, shows.variation) !== undefined;
  for (const end = performance.now() + LONGEST_MS; isDrawn() && performance.now() < end;) {
    await sleep(STEP_MS);
  }
  setShows(origin.id, undefined);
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

    await sleep(STEP_MS);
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
