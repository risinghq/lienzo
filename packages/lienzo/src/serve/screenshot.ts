import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { markRoot } from "../bridge/theme.ts";
import { revealVariation, showVersion, showing } from "../bridge/version.ts";
import { ATTRIBUTE, VARIATION, type FrameData, type NoteElement } from "../protocol.ts";

// Every screenshot goes here. An MCP reply attaches no image from elsewhere.
export const SCREENSHOTS = path.join(os.tmpdir(), "lienzo", "screenshots");

type Refs = Pick<NoteElement, "at" | "index">[];

// A part of a page: a box in the window once the page is scrolled to `top`.
export type Region = { x: number; y: number; width: number; height: number; top: number };

// How long a picture may take. An agent waits for it.
const PICTURE_MS = 12_000;

// Runs in the page.
function outline({ attribute, refs }: { attribute: string; refs: Refs }) {
  const nodes = refs.flatMap(
    ({ at, index }) =>
      document.querySelectorAll<HTMLElement>(`[${attribute}="${CSS.escape(at)}"]`)[index] ?? [],
  );

  nodes[0]?.scrollIntoView({ block: "center", behavior: "instant" });
  for (const node of nodes) node.style.setProperty("outline", "3px solid #ff2d8d", "important");
}

// Runs in the page. Waits until no animation that ends has run for a moment, so
// that what fades in as the page opens is there. A page can start them without
// end, so the wait has one.
async function settle() {
  const QUIET = 200;
  const LONGEST = 3000;
  const ends = (animation: Animation) =>
    animation.playState === "running" &&
    Number.isFinite(Number(animation.effect?.getComputedTiming().endTime));

  await document.fonts.ready;
  const start = performance.now();
  let busy = start;
  for (let now = start; now - busy < QUIET && now - start < LONGEST; now = performance.now()) {
    if (document.getAnimations().some(ends)) busy = now;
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
  refs: Refs;
  parent: boolean;
  last: Region | undefined;
};

// Draws the part of a page around some elements into `file`, and returns the
// part. Undefined when the page has nothing to show there.
export async function picture(drawn: Drawn): Promise<Region | undefined> {
  const { url, width, height, file, refs, parent, last } = drawn;
  const around = { attribute: ATTRIBUTE, refs, parent, last };

  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome" });
  const late = setTimeout(() => void browser.close(), PICTURE_MS);
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(url, { waitUntil: "load" });
    await page.evaluate(scrollTo, around);
    await page.evaluate(settle);
    // What faded in can have moved the elements.
    const region = await page.evaluate(scrollTo, around);
    if (region) await page.screenshot({ path: file, clip: region });

    return region;
  } finally {
    clearTimeout(late);
    await browser.close();
  }
}

// Draws a page in headless Chrome at a size and writes it as a PNG in the
// system's temporary directory. The page is drawn at the top, around the version
// the frame shows, or around the first of the marked elements.
export async function screenshot(
  { id, url, width, height, shows, theme }: Omit<FrameData, "path">,
  marked: Refs = [],
): Promise<string> {
  const file = path.join(SCREENSHOTS, `${id}-${Date.now()}.png`);
  await mkdir(SCREENSHOTS, { recursive: true });

  // Loaded here, since every command that does not draw would pay for it.
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme?.scheme });
    await page.goto(url, { waitUntil: "load" });
    if (theme) await page.evaluate(markRoot, theme);
    if (shows) {
      const name = shows.variation;
      await page.waitForSelector(`[${VARIATION}="${name}"]`, { state: "attached", timeout: 5_000 });
      await page.evaluate(showVersion, showing(shows));
      await page.evaluate(revealVariation, { variation: VARIATION, name });
    }
    if (marked.length > 0) await page.evaluate(outline, { attribute: ATTRIBUTE, refs: marked });
    await page.evaluate(settle);
    await page.screenshot({ path: file });
  } finally {
    await browser.close();
  }

  return file;
}
