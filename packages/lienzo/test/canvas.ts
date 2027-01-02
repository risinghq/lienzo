import { expect } from "bun:test";
import { readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";
import { idOf } from "../src/project/address.ts";
import { loadProject, type Project } from "../src/project/project.ts";
import { dev, type Running } from "../src/serve/dev.ts";

export const repo = path.resolve(import.meta.dir, "..");

export type Canvas = {
  root: string;
  project: Project;
  page: Page;
  reload(): Promise<void>;
  close(): Promise<void>;
};

// A frame's elements show before its bridge listens, under Next as soon as the
// server streams the HTML, and a click that lands first selects nothing. The
// bridge adopts the stylesheet that hides scrollbars once it has wired its events.
async function framesListen(page: Page) {
  await page.waitForFunction(() => {
    const frames = [...document.querySelectorAll("iframe")];
    return (
      frames.length > 0 &&
      frames.every((frame) => (frame.contentDocument?.adoptedStyleSheets.length ?? 0) > 0)
    );
  });
}

// A page that was loading at a write it did not get loads again, which would
// take away what a test had started in it.
async function framesHearVite(page: Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll("iframe")].every(
      ({ contentDocument: framed }) =>
        framed?.readyState === "complete" && framed.documentElement.dataset.hot === "",
    ),
  );
}

// Writes a file as an editor would. The watcher of Vite drops a change that
// lands within 50 ms of the one before, and lienzo covers only its own writes.
export async function save(file: string, text: string) {
  await Bun.sleep(100);
  await Bun.write(file, text);
}

// The id of the element whose tag starts a line of a file.
export function idAt({ project }: Canvas, file: string, line: number): string {
  const source = readFileSync(path.join(project.root, file), "utf8");
  const column = source.split("\n")[line - 1]!.search(/\S/) + 1;

  return idOf(project, `${file}:${line}:${column}`, source);
}

export async function until(holds: () => Promise<boolean>, limit = 10_000) {
  for (const deadline = Date.now() + limit; Date.now() < deadline; await Bun.sleep(50)) {
    if (await holds()) return;
  }
  throw new Error(`never held: ${holds}`);
}

// A click can land on a control a re-render is replacing, where nothing comes
// of it; a person would press it again. Presses `opener` until `inside` is
// there — `inside` must be something only the press opens, so a second press
// cannot undo the first.
export async function openUntil(opener: Locator, inside: Locator) {
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; await Bun.sleep(250)) {
    if ((await inside.count()) > 0) return;
    await opener.click().catch(() => null);
  }
  expect(await inside.count()).toBeGreaterThan(0);
}

let at: Canvas | undefined;

// What a bound canvas gives the helpers below and the tests that use them.
export let start = "";

const root = () => at!.root;
const page = () => at!.page;

// Points the shared helpers at a canvas, and makes its copy its own
// repository, so a commit from the canvas lands there and not in lienzo's.
// `start` is the commit each test's afterEach checks the tree back against.
export function bind(canvas: Canvas) {
  at = canvas;
  git("init", "--quiet");
  git("config", "user.name", "lienzo test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  git("add", ".");
  git("commit", "--quiet", "-m", "start");
  start = git("rev-parse", "HEAD").trim();
}

export function git(...args: string[]): string {
  const run = Bun.spawnSync(["git", ...args], { cwd: root() });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());

  return run.stdout.toString();
}

// The head and the working tree, for the afterEach that checks a test undid
// its own edits.
export const tree = () => ({
  head: git("rev-parse", "HEAD").trim(),
  status: git("status", "--porcelain"),
});

// The source of a file of the copy, as the test would read it.
export const source = (file = "src/App.tsx") => Bun.file(path.join(root(), file)).text();

// The narrow frame, where the fixture's `md:` classes do not apply.
export const phone = () => page().frameLocator("iframe").first();
export const inspector = () => page().locator("[data-inspector]");
export const elementAt = (line: number) => idAt(at!, "src/App.tsx", line);
export const layerAt = (line: number) =>
  page().locator(`[data-layers] [role=treeitem][data-at="${elementAt(line)}"]`);
export const padding = () =>
  phone()
    .locator("#save")
    .evaluate((node) => getComputedStyle(node).paddingTop);
export const alsoSelected = () => page().locator("[data-also-selected]");

// Reloads the page and waits for its frames to listen and hear Vite again.
export const reload = () => at!.reload();

// A click on an element that is selected already changes nothing a test can wait
// for. The page tells the canvas of it a moment later, and that takes the focus
// out of the field the test is typing in by then.
export async function clearSelection() {
  await page().evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await until(async () => {
    await page().keyboard.press("Escape");
    return (await inspector().count()) === 0;
  });
}

export type Shown =
  | "color"
  | "height"
  | "left"
  | "marginTop"
  | "paddingTop"
  | "right"
  | "rowGap"
  | "top"
  | "width";

// Waits for a computed value in the first frames, one value per frame. A frame
// that reloads lacks the element for a moment.
export async function framesShow(selector: string, property: Shown, ...values: string[]) {
  const shown = () =>
    page().evaluate(
      ({ selector, property, count }) =>
        [...document.querySelectorAll("iframe")].slice(0, count).map((frame) => {
          const node = frame.contentDocument?.querySelector(selector);
          return node ? getComputedStyle(node)[property] : null;
        }),
      { selector, property, count: values.length },
    );

  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(20)) {
    if (Bun.deepEquals(await shown(), values)) return;
  }
  expect(await shown()).toEqual(values);
}

// Waits for an edit to reach the source. When it does not, the failure shows
// the canvas's notice beside the source, which tells a refused edit from one
// that never ran.
//
// A frame that shows a typed value does not prove the write: it shows the value
// before the edit is answered.
export async function sourceBecomes(expected: string, read: () => Promise<string> = source) {
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; await Bun.sleep(50)) {
    if ((await read()) === expected) return;
  }
  const notice = await page().locator("[data-notice]").allTextContents();
  expect({ source: await read(), notice }).toEqual({
    source: expected,
    notice: [],
  });
}

export async function centreOf(locator: ReturnType<Page["locator"]>) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export const scaleOf = () =>
  page()
    .locator("iframe")
    .first()
    .evaluate((node) => node.getBoundingClientRect().width / (node as HTMLElement).offsetWidth);

// A wheel over a frame zooms by message, so the zoom ends after the last turn.
export async function zoomInOn(locator: ReturnType<Page["locator"]>, turns: number) {
  const wanted = Math.min(4, (await scaleOf()) * Math.exp((120 * turns) / 200));
  const at = await centreOf(locator);
  await page().mouse.move(at.x, at.y);
  await page().keyboard.down("Control");
  for (let left = turns; left > 0; left--) await page().mouse.wheel(0, -120 * Math.min(left, 1));
  await page().keyboard.up("Control");

  for (const deadline = Date.now() + 5_000; Date.now() < deadline; await Bun.sleep(20)) {
    if (Math.abs((await scaleOf()) - wanted) < 0.001) return;
  }
  throw new Error(`the canvas never zoomed to ${wanted}, it is at ${await scaleOf()}`);
}

// Presses a handle and returns where. The handles follow a zoom a frame late,
// and a hover waits until the handle is still.
export async function hold(handle: ReturnType<Page["locator"]>) {
  await handle.hover();
  const at = await centreOf(handle);
  await page().mouse.down();

  return at;
}

// Drags a handle down by pixels of the page, and keeps the button held.
export async function dragDown(handle: ReturnType<Page["locator"]>, pixels: number) {
  const scale = await scaleOf();
  const from = await hold(handle);
  await page().mouse.move(from.x, from.y + pixels * scale, { steps: 5 });
}

// A point between the first two frames.
export async function gap() {
  const [a, b] = [
    (await page().locator("iframe").nth(0).boundingBox())!,
    (await page().locator("iframe").nth(1).boundingBox())!,
  ];
  return { x: (a.x + a.width + b.x) / 2, y: a.y + a.height / 2 };
}

// Returns the command's envelope: a refused command is `{ok: false, reason}`
// and tests assert on it, so a non-zero exit is not an error here.
export function cli(...args: string[]) {
  const done = Bun.spawnSync(["bun", path.join(repo, "src/cli.ts"), ...args, "--root", root()]);

  return JSON.parse(done.stdout.toString()) as unknown;
}

// The canvas in Chrome, on a copy of a fixture that `lienzo dev` serves. The
// copy sits inside the repo, so it resolves the repo's node_modules. `prepare`
// changes the copy before it is served.
export async function openCanvas(
  fixture:
    | "react"
    | "react-18"
    | "preact"
    | "solid"
    | "svelte"
    | "vue"
    | "next"
    | "astro"
    | "storybook",
  prepare?: (root: string) => Promise<void>,
): Promise<Canvas> {
  const copies = path.join(repo, ".tmp");
  await mkdir(copies, { recursive: true });
  // Its notes are kept by its path, so no two copies share one.
  const root = await mkdtemp(path.join(copies, `canvas-${fixture}-`));
  await cp(path.join(repo, "fixture", fixture), root, { recursive: true });
  await prepare?.(root);

  let running: Running | undefined;
  let browser: Browser | undefined;

  const close = async () => {
    await browser?.close();
    await running?.close();
    await rm(root, { recursive: true, force: true });
  };

  try {
    const project = await loadProject(root);
    running = await dev(project, 0);
    browser = await chromium.launch({ channel: "chrome" });
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    // Marks each document once Vite's client in it is connected.
    await page.addInitScript(() => {
      window.WebSocket = class extends WebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          if (protocols !== "vite-hmr") return;
          this.addEventListener("message", () => (document.documentElement.dataset.hot = ""), {
            once: true,
          });
        }
      };
    });
    await page.goto(running.canvas);
    // Under every test's own timeout. When a test times out, Bun kills the
    // processes it spawned, the browser among them, and every later test in
    // the file fails on a closed page; a wait that fails first names its step.
    page.setDefaultTimeout(20_000);
    const ready = async () => {
      await framesListen(page);
      if (fixture !== "next") await framesHearVite(page);
    };
    await ready();

    const reload = async () => {
      await page.reload();
      await ready();
    };

    return { root, project, page, reload, close };
  } catch (error) {
    await close();
    throw error;
  }
}
