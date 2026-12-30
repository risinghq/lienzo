import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EMPTY_MS, holdsSomething } from "../bridge/drawn.ts";
import { markRoot } from "../bridge/theme.ts";
import { revealVariation, showVersion, showing } from "../bridge/version.ts";
import {
  ATTRIBUTE,
  VARIATION,
  VERSION,
  type FrameData,
  type NoteArea,
  type NoteElement,
  type PageView,
  type ShownVersion,
} from "../protocol.ts";
import { fileOf } from "../source/location.ts";
import type { Page } from "playwright-core";
import { withPage, type View } from "./chrome.ts";

// Every screenshot goes here. An MCP reply attaches no image from elsewhere.
export const SCREENSHOTS = path.join(os.tmpdir(), "lienzo", "screenshots");

// Tells apart the files of drawings that start in the same millisecond.
let drawings = 0;

type Framed = {
  id: string;
  url: string;
  width: number;
  height: number;
  theme?: FrameData["theme"];
  // Whether the page may be one that was opened ahead.
  mayBeAhead?: boolean;
};

// A page at a size, as every drawing of it opens it.
export const viewOf = ({ url, width, height, theme }: Omit<Framed, "id">): View => ({
  url,
  options: { viewport: { width, height }, colorScheme: theme?.scheme },
});

type Refs = Pick<NoteElement, "at" | "index">[];

// What to draw a page around: some elements, or an area that the first of them
// holds.
export type Marked = { refs: Refs; area?: NoteArea };

// A part of a page: a box in the window once the page is scrolled to `top`.
export type Region = { x: number; y: number; width: number; height: number; top: number };

// How long a picture may take. An agent waits for it.
const PICTURE_MS = 12_000;

// How long a page may take to draw a version once it has loaded.
const VERSION_MS = 5_000;

// The box put over an area answers to this, as an element does to its location.
const AREA = "lienzo:area";

type Held = { attribute: string; name: string; holder: Refs[number]; area: NoteArea };

// Runs in the page. Puts a box over the area where its holder is now.
function placeArea({ attribute, name, holder, area }: Held) {
  const placed = (at: string) =>
    document.querySelectorAll<HTMLElement>(`[${attribute}="${CSS.escape(at)}"]`);
  const node = placed(holder.at)[holder.index];
  const box = placed(name)[0] ?? document.createElement("div");
  if (!node) return box.remove();

  const { left, top } = node.getBoundingClientRect();
  box.setAttribute(attribute, name);
  Object.assign(box.style, {
    position: "absolute",
    zIndex: "2147483647",
    pointerEvents: "none",
    left: `${left + scrollX + area.x}px`,
    top: `${top + scrollY + area.y}px`,
    width: `${area.width}px`,
    height: `${area.height}px`,
  });
  document.documentElement.append(box);
}

// The elements to draw the page around, one of them the box of the area.
async function refsIn(page: Page, { refs, area }: Marked): Promise<Refs> {
  const [holder] = refs;
  if (!holder || !area) return refs;

  await page.evaluate(placeArea, { attribute: ATTRIBUTE, name: AREA, holder, area });
  return [{ at: AREA, index: 0 }];
}

// Runs in the page.
function outline({ attribute, refs }: { attribute: string; refs: Refs }) {
  const nodes = refs.flatMap(
    ({ at, index }) =>
      document.querySelectorAll<HTMLElement>(`[${attribute}="${CSS.escape(at)}"]`)[index] ?? [],
  );

  nodes[0]?.scrollIntoView({ block: "center", behavior: "instant" });
  for (const node of nodes) node.style.setProperty("outline", "3px solid #ff2d8d", "important");
}

// Runs in the page. Takes each animation that ends to its end, so that what
// fades in as the page opens is there, until none has started for a moment. A
// page can start them without end, so the wait has one.
async function settle() {
  const QUIET = 200;
  const LONGEST = 3000;
  // One that follows the scroll runs for as long as the page is open.
  const ends = (animation: Animation) =>
    animation.playState === "running" &&
    animation.playbackRate !== 0 &&
    animation.timeline === document.timeline &&
    Number.isFinite(Number(animation.effect?.getComputedTiming().endTime));

  await document.fonts.ready;
  const start = performance.now();
  let busy = start;
  for (let now = start; now - busy < QUIET && now - start < LONGEST; now = performance.now()) {
    const running = document.getAnimations().filter(ends);
    if (running.length > 0) busy = now;
    for (const animation of running) animation.finish();
    await new Promise(requestAnimationFrame);
  }
}

type Around = { attribute: string; refs: Refs; parent: boolean; last: Region | undefined };

// Runs in the page. Scrolls to the elements, or to the `last` region when the
// page draws none of them now. `parent` takes the box they sit in, for a note
// about what stands beside them.
function scrollTo({ attribute, refs, parent, last }: Around): Region | undefined {
  const PADDING = 32;
  const nodes = refs.flatMap(({ at, index }) => {
    const node = document.querySelectorAll(`[${attribute}="${CSS.escape(at)}"]`)[index];
    return (parent ? node?.parentElement : node) ?? [];
  });
  if (nodes.length === 0) {
    if (last) window.scrollTo({ top: last.top, behavior: "instant" });
    return last;
  }

  nodes[0]!.scrollIntoView({ block: "center", behavior: "instant" });
  const boxes = nodes.map((node) => node.getBoundingClientRect());
  const left = Math.max(0, Math.min(...boxes.map((box) => box.left)) - PADDING);
  const top = Math.max(0, Math.min(...boxes.map((box) => box.top)) - PADDING);
  const right = Math.min(innerWidth, Math.max(...boxes.map((box) => box.right)) + PADDING);
  const bottom = Math.min(innerHeight, Math.max(...boxes.map((box) => box.bottom)) + PADDING);
  if (right <= left || bottom <= top) return undefined;

  return { x: left, y: top, width: right - left, height: bottom - top, top: scrollY };
}

type Drawn = {
  url: string;
  width: number;
  height: number;
  file: string;
  marked: Marked;
  parent: boolean;
  last: Region | undefined;
  mayBeAhead: boolean;
};

// Draws the part of a page around some elements into `file`, and returns the
// part. Undefined when the page has nothing to show there.
export async function picture(drawn: Drawn): Promise<Region | undefined> {
  const { url, width, height, file, marked, parent, last, mayBeAhead } = drawn;
  const scroll = async (page: Page) =>
    page.evaluate(scrollTo, {
      attribute: ATTRIBUTE,
      refs: await refsIn(page, marked),
      parent,
      last,
    });

  async function draw(page: Page) {
    await scroll(page);
    await page.evaluate(settle);
    // What faded in can have moved the elements.
    const region = await scroll(page);
    if (region) await page.screenshot({ path: file, clip: region });

    return region;
  }

  return withPage(viewOf({ url, width, height }), draw, { mayBeAhead, limit: PICTURE_MS });
}

async function show(page: Page, shown: ShownVersion) {
  const { variation, version } = shown;
  const named = `[${VARIATION}="${variation}"][${VERSION}="${version}"]`;
  await page
    .waitForSelector(named, { state: "attached", timeout: VERSION_MS })
    .catch((cause: unknown) => {
      throw new Error(`the page draws no version "${version}" of "${variation}"`, { cause });
    });

  await page.evaluate(showVersion, showing(shown));
  await page.evaluate(revealVariation, { variation: VARIATION, name: variation });
}

// Loads a page in headless Chrome at a size and has `draw` write PNGs of it in
// the system's temporary directory.
async function shotsOf(
  frame: Framed,
  draw: (page: Page, shoot: (name?: string) => Promise<string>) => Promise<string[]>,
): Promise<string[]> {
  const { id, theme, mayBeAhead } = frame;
  await mkdir(SCREENSHOTS, { recursive: true });

  async function shots(page: Page) {
    if (theme) await page.evaluate(markRoot, theme);

    return draw(page, async (name) => {
      const named = [id, name, Date.now(), ++drawings].filter((part) => part !== undefined);
      const file = path.join(SCREENSHOTS, `${named.join("-")}.png`);
      await page.screenshot({ path: file });

      return file;
    });
  }

  return withPage(viewOf(frame), shots, { mayBeAhead });
}

// Draws a page at the top, or around the first of the marked elements.
export async function screenshot(frame: Framed, marked: Marked = { refs: [] }): Promise<string> {
  async function mark(page: Page) {
    if (marked.refs.length === 0) return;
    await page.evaluate(outline, { attribute: ATTRIBUTE, refs: await refsIn(page, marked) });
  }

  const [file] = await shotsOf(frame, async (page, shoot) => {
    await mark(page);
    await page.evaluate(settle);
    // What faded in can have moved the elements.
    await mark(page);

    return [await shoot()];
  });

  return file!;
}

// How long what a page asks for after it loaded may take to arrive.
const ASKING_MS = 3_000;

// Runs in the page. The addresses of its elements.
const addressesIn = (attribute: string) => [
  ...new Set(
    [...document.querySelectorAll(`[${attribute}]`)].map((one) => one.getAttribute(attribute)!),
  ),
];

// Draws a page for a frame that does not run it. Returns what the page used:
// the paths it asked its server for, and the files its elements are written in.
// An app draws nothing until its scripts ran, and often asks for data after
// that, so the load alone does not say that the page is there.
export async function drawView(page: Page, url: string, view: PageView) {
  const { width, height, theme, shows } = view;
  const { origin } = new URL(url);
  const asked = new Set<string>();
  page.on("request", (request) => {
    const to = new URL(request.url());
    if (to.origin === origin && !to.pathname.includes("/node_modules/")) asked.add(to.pathname);
  });

  await page.setViewportSize({ width, height });
  if (theme?.scheme) await page.emulateMedia({ colorScheme: theme.scheme });
  await page.goto(url, { waitUntil: "load" });
  // A page that stays empty, or asks without end, is drawn as it is.
  await page.waitForFunction(holdsSomething, undefined, { timeout: EMPTY_MS }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: ASKING_MS }).catch(() => {});

  if (theme) await page.evaluate(markRoot, theme);
  if (shows) await show(page, shows);
  await page.evaluate(settle);

  const png = await page.screenshot();
  const files = (await page.evaluate(addressesIn, ATTRIBUTE)).map(fileOf);

  return { png, uses: [...asked, ...new Set(files.map((file) => `/${file}`))] };
}

// Draws a page once around each version, in order, from a single load.
export function versionShots(frame: Framed, versions: ShownVersion[]): Promise<string[]> {
  return shotsOf(frame, async (page, shoot) => {
    const files: string[] = [];
    for (const shown of versions) {
      await show(page, shown);
      await page.evaluate(settle);
      files.push(await shoot(shown.version));
    }

    return files;
  });
}
