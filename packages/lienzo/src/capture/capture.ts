import os from "node:os";
import { chromium, type Browser, type Page } from "playwright-core";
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

// Performs one step on the element its stamp names. A stamp that matches no
// element, or several, fails the frame: a flow that cannot find its target
// would otherwise capture the wrong state.
async function act(page: Page, frame: string, step: Step): Promise<void> {
  const all = page.locator(`[data-lz="${step.at}"]`);
  const found = await all.count();
  if (step.nth === undefined && found !== 1) {
    throw new Error(`frame "${frame}": ${step.at} matches ${found} elements`);
  }
  if (step.nth !== undefined && step.nth >= found) {
    throw new Error(`frame "${frame}": ${step.at} has no element ${step.nth} of ${found}`);
  }
  const target = step.nth === undefined ? all : all.nth(step.nth);

  if (step.do === "click") await target.click();
  else if (step.do === "hover") await target.hover();
  else if (step.do === "fill") await target.fill(step.value);
  else if (step.do === "press") await target.press(step.key);
  await page.evaluate(SETTLED);
}

// The browser every capture runs in. It rasterizes in software: Chrome's GPU
// raster moves an antialiased edge by one level between two loads of the same
// page, which fails a determinism check for no change a person made.
export function launch(): Promise<Browser> {
  return chromium.launch({
    channel: "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader"],
  });
}

export async function rendererOf(browser: Browser): Promise<string> {
  return `chrome-${browser.version()}/${os.platform()}-${os.arch()}`;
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
        await act(page, frame.id, step).catch((error: Error) => {
          throw new Error(`step ${index + 1} of ${error.message}`);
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
