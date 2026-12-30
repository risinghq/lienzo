import { readFile } from "node:fs/promises";
import { chromium, type Browser, type Page } from "playwright-core";

export type Bench = {
  frames: number;
  // What drew it at the start, at rest and at the end. Chrome gives up a GPU
  // that fails under the load, and draws the rest on the CPU.
  renderers: string[];
  // From the first request until every frame shows its page.
  load: { ms: number; pan: Motion };
  // Once the canvas has rested.
  rest: { livePages: number; nodes: number; memoryMB: number; cpuPercent: number };
  // At the zoom the canvas opens with, and with every frame in view.
  working: { pan: Motion; zoom: Motion };
  overview: { pan: Motion; zoom: Motion };
};

// What a gesture cost: the animation frames the page drew while it ran.
// The milliseconds are the main thread's work for one of them.
export type Motion = {
  fps: number;
  p95: number;
  worst: number;
  layouts: number;
  scriptMs: number;
  styleMs: number;
  layoutMs: number;
  taskMs: number;
};

const FRAME_KEY = "lienzo.frames";
const VIEWPORT = { width: 1440, height: 900 };
const MIDDLE = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 };
const STEPS = 120;
const COLUMNS = 10;
const CELL = { width: 1360, height: 960 };

const LOAD_LIMIT_MS = 240_000;
const REST_MS = 3000;

// An animation-frame clock the gesture reads back.
const CLOCK = `
  window.__lz = { times: [] };
  const tick = (now) => { window.__lz.times.push(now); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
`;

const NEXT_FRAME = "new Promise((done) => requestAnimationFrame(() => done()))";

const ALL_SHOWN = `document.querySelectorAll("[data-frame-loading]").length === 0`;

function seedFrames(paths: string[], count: number) {
  const frames = Array.from({ length: count }, (_, index) => {
    const phone = index % 2 === 0;

    return {
      id: `bench-${index}`,
      path: paths[index % paths.length],
      width: phone ? 390 : 1280,
      height: phone ? 844 : 800,
      x: (index % COLUMNS) * CELL.width,
      y: Math.floor(index / COLUMNS) * CELL.height,
    };
  });

  return `localStorage.setItem(${JSON.stringify(FRAME_KEY)}, ${JSON.stringify(JSON.stringify(frames))});`;
}

// The browser a person has: it draws with the GPU when the machine has one.
const launch = () =>
  chromium.launch({
    channel: "chrome",
    args: ["--use-angle=gl-egl", "--ignore-gpu-blocklist"],
  });

type Usage = { memoryMB: number; cpuSeconds: number };

// What every process of the browser holds for itself, and the time it worked.
async function usageOf(browser: Browser): Promise<Usage> {
  const cdp = await browser.newBrowserCDPSession();
  const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
  await cdp.detach();

  const PAGE_BYTES = 4096;
  const pages = await Promise.all(
    processInfo.map(async ({ id }) => {
      const statm = await readFile(`/proc/${id}/statm`, "utf8").catch(() => "0 0 0");
      const [, resident, shared] = statm.split(" ").map(Number);
      return resident! - shared!;
    }),
  );

  return {
    memoryMB: Math.round((pages.reduce((sum, own) => sum + own, 0) * PAGE_BYTES) / 1e6),
    cpuSeconds: processInfo.reduce((sum, { cpuTime }) => sum + cpuTime, 0),
  };
}

// What draws the canvas, and whether it is a GPU: "SwiftShader" is the CPU.
async function rendererOf(browser: Browser): Promise<string> {
  const cdp = await browser.newBrowserCDPSession();
  const { gpu } = await cdp.send("SystemInfo.getInfo");
  await cdp.detach();
  const { glRenderer } = (gpu.auxAttributes ?? {}) as { glRenderer?: string };

  return `${glRenderer ?? "unknown"}, ${gpu.featureStatus?.rasterization ?? "unknown"}`;
}

type Counts = {
  layouts: number;
  nodes: number;
  script: number;
  style: number;
  layout: number;
  task: number;
};
type Counters = () => Promise<Counts>;

async function countersOf(page: Page): Promise<Counters> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");

  return async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const by = (name: string) => metrics.find((metric) => metric.name === name)?.value ?? 0;

    return {
      layouts: by("LayoutCount"),
      nodes: by("Nodes"),
      script: by("ScriptDuration"),
      style: by("RecalcStyleDuration"),
      layout: by("LayoutDuration"),
      task: by("TaskDuration"),
    };
  };
}

async function motion(
  page: Page,
  read: Counters,
  step: (index: number) => Promise<void>,
): Promise<Motion> {
  await page.evaluate("window.__lz.times.length = 0");
  const before = await read();
  for (let index = 0; index < STEPS; index++) {
    await step(index);
    await page.evaluate(NEXT_FRAME);
  }
  const after = await read();
  const times = (await page.evaluate("window.__lz.times")) as number[];

  const gaps = times.slice(1).map((time, index) => time - times[index]!);
  const sorted = gaps.toSorted((one, other) => one - other);
  const total = times.length > 1 ? times.at(-1)! - times[0]! : 1;
  const each = (kind: "script" | "style" | "layout" | "task") =>
    Math.round(((after[kind] - before[kind]) * 10_000) / Math.max(1, gaps.length)) / 10;

  return {
    fps: Math.round((gaps.length / total) * 1000),
    p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
    worst: Math.round(sorted.at(-1) ?? 0),
    layouts: after.layouts - before.layouts,
    scriptMs: each("script"),
    styleMs: each("style"),
    layoutMs: each("layout"),
    taskMs: each("task"),
  };
}

// Out over new frames and back, as a hand looks around.
const pan = (page: Page, read: Counters) =>
  motion(page, read, (index) => {
    const way = index < STEPS / 2 ? 1 : -1;
    return page.mouse.wheel(40 * way, 30 * way);
  });

async function zoom(page: Page, read: Counters): Promise<Motion> {
  await page.keyboard.down("Control");
  const zoomed = await motion(page, read, (index) =>
    page.mouse.wheel(0, index < STEPS / 2 ? -8 : 8),
  );
  await page.keyboard.up("Control");

  return zoomed;
}

// Opens `count` frames of the pages on the canvas at `canvas`, then pans and
// zooms the way a person's hand does and reports what the browser drew.
export async function bench(canvas: string, paths: string[], count: number): Promise<Bench> {
  const browser = await launch();

  try {
    const page = await browser.newPage({ viewport: VIEWPORT });
    await page.addInitScript(seedFrames(paths, count));
    await page.addInitScript(CLOCK);
    const read = await countersOf(page);
    const renderers = [await rendererOf(browser)];

    const started = performance.now();
    await page.goto(canvas, { waitUntil: "commit" });
    await page.waitForSelector("[data-frame]", { timeout: LOAD_LIMIT_MS });
    await page.mouse.move(MIDDLE.x, MIDDLE.y);
    const panWhileLoading = await pan(page, read);
    await page.waitForFunction(ALL_SHOWN, undefined, { timeout: LOAD_LIMIT_MS, polling: 100 });
    const loadMs = Math.round(performance.now() - started);

    await page.waitForTimeout(REST_MS);
    const before = await usageOf(browser);
    await page.waitForTimeout(REST_MS);
    const after = await usageOf(browser);
    const rest = {
      livePages: await page.locator("iframe").count(),
      nodes: (await read()).nodes,
      memoryMB: after.memoryMB,
      cpuPercent: Math.round(((after.cpuSeconds - before.cpuSeconds) / REST_MS) * 100_000),
    };

    renderers.push(await rendererOf(browser));

    const working = { pan: await pan(page, read), zoom: await zoom(page, read) };
    await page.keyboard.press("Shift+Digit1");
    await page.waitForTimeout(REST_MS);
    const overview = { pan: await pan(page, read), zoom: await zoom(page, read) };

    return {
      frames: count,
      renderers: [...renderers, await rendererOf(browser)],
      load: { ms: loadMs, pan: panWhileLoading },
      rest,
      working,
      overview,
    };
  } finally {
    await browser.close();
  }
}
