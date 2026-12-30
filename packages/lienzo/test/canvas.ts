import { readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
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

// A page that connects after a write it did not get loads again, which would
// take away what a test had started in it.
async function framesHearVite(page: Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll("iframe")].every(
      (frame) => frame.contentDocument?.documentElement.dataset.hot === "",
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

export async function until(holds: () => Promise<boolean>) {
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; await Bun.sleep(50)) {
    if (await holds()) return;
  }
  throw new Error(`never held: ${holds}`);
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
