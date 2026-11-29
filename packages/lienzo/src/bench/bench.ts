import type { Page } from "playwright-core";
import { launch } from "../capture/capture.ts";

export type Bench = {
  frames: number;
  load: { ms: number; nodes: number; heapMB: number };
  pan: Motion;
  zoom: Motion;
};

// What a gesture cost: the animation frames the page drew while it ran.
export type Motion = { fps: number; p95: number; worst: number; layouts: number; recalcs: number };

const FRAME_KEY = "lienzo.frames";
const STEPS = 120;

// An animation-frame clock the gesture reads back. A frame later than 50ms is
// a stall a person feels.
const CLOCK = `
  window.__lz = { times: [] };
  const tick = (now) => { window.__lz.times.push(now); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
`;

function seedFrames(path: string, count: number) {
  const frames = Array.from({ length: count }, (_, index) => {
    const phone = index % 2 === 0;

    return {
      id: `bench-${index}`,
      path,
      width: phone ? 390 : 1280,
      height: phone ? 844 : 800,
    };
  });

  return `localStorage.setItem(${JSON.stringify(FRAME_KEY)}, ${JSON.stringify(JSON.stringify(frames))});`;
}

async function counters(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");

  return async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const by = (name: string) => metrics.find((metric) => metric.name === name)?.value ?? 0;

    return {
      layouts: by("LayoutCount"),
      recalcs: by("RecalcStyleCount"),
      nodes: by("Nodes"),
      heap: by("JSHeapUsedSize"),
    };
  };
}

async function gesture(
  page: Page,
  read: Awaited<ReturnType<typeof counters>>,
  move: () => Promise<void>,
): Promise<Motion> {
  await page.evaluate("window.__lz.times.length = 0");
  const before = await read();
  await move();
  const after = await read();
  const times = (await page.evaluate("window.__lz.times")) as number[];

  const gaps = times.slice(1).map((time, index) => time - times[index]!);
  const sorted = [...gaps].sort((a, b) => a - b);
  const total = times.length > 1 ? times.at(-1)! - times[0]! : 1;

  return {
    fps: Math.round((gaps.length / total) * 1000),
    p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
    worst: Math.round(sorted.at(-1) ?? 0),
    layouts: after.layouts - before.layouts,
    recalcs: after.recalcs - before.recalcs,
  };
}

// Opens `count` frames of `path` on the canvas at `canvas`, waits for them to
// load, then pans and zooms the way a person's hand does and reports what the
// browser drew.
export async function bench(canvas: string, path: string, count: number): Promise<Bench> {
  const browser = await launch();

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(seedFrames(path, count));
    await page.addInitScript(CLOCK);

    const read = await counters(page);
    const started = Date.now();
    await page.goto(canvas, { waitUntil: "load" });
    await page.waitForFunction(
      (want) => document.querySelectorAll("iframe").length === want,
      count,
    );
    await page.waitForTimeout(4000);

    const loaded = await read();
    await page.mouse.move(720, 450);

    const panned = await gesture(page, read, async () => {
      for (let step = 0; step < STEPS; step++) {
        await page.mouse.wheel(step % 2 ? 40 : -40, 30);
        await page.evaluate("new Promise((done) => requestAnimationFrame(() => done()))");
      }
    });
    const zoomed = await gesture(page, read, async () => {
      await page.keyboard.down("Control");
      for (let step = 0; step < STEPS; step++) {
        await page.mouse.wheel(0, step < STEPS / 2 ? -30 : 30);
        await page.evaluate("new Promise((done) => requestAnimationFrame(() => done()))");
      }
      await page.keyboard.up("Control");
    });

    return {
      frames: count,
      load: {
        ms: Date.now() - started,
        nodes: loaded.nodes,
        heapMB: Math.round(loaded.heap / 1e6),
      },
      pan: panned,
      zoom: zoomed,
    };
  } finally {
    await browser.close();
  }
}
