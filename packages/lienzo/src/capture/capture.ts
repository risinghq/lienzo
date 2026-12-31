import type { Browser, ElementHandle, Locator, Page } from "playwright-core";
import { saysOf, targetOf } from "../bridge/target.ts";
import type { Step } from "../project/step.ts";

export type Frame = {
  id: string;
  path: string;
  steps: Step[];
  width: number;
  height: number;
};
export type Shot = { png: Uint8Array; files: string[] };

// The instant every page sees as now.
const NOW = new Date("2026-01-01T00:00:00Z");

// A page's random numbers are the same on every capture.
const SEEDED = `(() => {
  let seed = 0x2f6e2b1;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();`;

// Waits for what changes a page after it loads: fonts, then two frames of
// layout.
const SETTLED = `(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
})()`;

// The source files the page's stamps name.
const STAMPED = `[...new Set([...document.querySelectorAll("[data-lz]")]
  .map((element) => element.getAttribute("data-lz").replace(/:\\d+:\\d+$/, "")))].sort()`;

// The element of a step that holds what its element says, which finds it after
// its lines moved.
async function saying(page: Page, step: Step): Promise<ElementHandle> {
  const handle = await page.evaluateHandle(
    `(() => { ${saysOf}; ${targetOf}; return targetOf("data-lz", ${JSON.stringify(step)}); })()`,
  );
  const found = handle.asElement();
  if (!found) throw new Error(`${step.at} is not "${step.says}", and no one other element is`);

  return found;
}

// The one element a step's stamp names, by its index when it names several.
async function stamped(page: Page, { at, nth }: Step): Promise<Locator> {
  const all = page.locator(`[data-lz="${at}"]`);
  const found = await all.count();
  if (nth === undefined && found !== 1) throw new Error(`${at} matches ${found} elements`);
  if (nth !== undefined && nth >= found) throw new Error(`${at} has no element ${nth} of ${found}`);

  return nth === undefined ? all : all.nth(nth);
}

// Performs one step. One that finds no element, or several, fails the frame: a
// flow that cannot find its target would otherwise capture the wrong state.
async function act(page: Page, step: Step): Promise<void> {
  const target = step.says === undefined ? await stamped(page, step) : await saying(page, step);

  if (step.do === "click") await target.click();
  else if (step.do === "hover") await target.hover();
  else if (step.do === "fill") await target.fill(step.value);
  else if (step.do === "press") await target.press(step.key);
  await page.evaluate(SETTLED);
}

// Draws each frame of a served build in a fresh page of one browser. A frame
// differs between two captures only by what the page itself does: the clock,
// random numbers, animation, fonts and the network are fixed.
export async function capture(browser: Browser, site: string, frames: Frame[]): Promise<Shot[]> {
  // A site may be given with a path or a trailing slash; a request's origin has neither.
  const origin = new URL(site).origin;
  const shots: Shot[] = [];

  for (const frame of frames) {
    const context = await browser.newContext({
      viewport: { width: frame.width, height: frame.height },
      deviceScaleFactor: 1,
      locale: "en-US",
      timezoneId: "UTC",
      colorScheme: "light",
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });

    try {
      await context.clock.setFixedTime(NOW);
      await context.addInitScript(SEEDED);
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      );

      const page = await context.newPage();
      const response = await page.goto(new URL(frame.path, origin).href, {
        waitUntil: "networkidle",
      });
      if (!response?.ok()) {
        throw new Error(
          `frame "${frame.id}": ${frame.path} answered ${response?.status() ?? "nothing"}`,
        );
      }

      await page.evaluate(SETTLED);
      for (const [index, step] of frame.steps.entries()) {
        await act(page, step).catch((error: Error) => {
          throw new Error(`step ${index + 1} of frame "${frame.id}": ${error.message}`);
        });
      }
      const png = await page.screenshot({ animations: "disabled", caret: "hide" });
      const files = await page.evaluate<string[]>(STAMPED);
      shots.push({ png, files });
    } finally {
      await context.close();
    }
  }

  return shots;
}
