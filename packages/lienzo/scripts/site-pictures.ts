// Draws the pictures of the landing page: the canvas itself, open on a copy of
// the demo. Run it after a change of the canvas's look.
//
//   bun run build && bun scripts/site-pictures.ts [picture...]
import { cp, mkdir, readdir, rm, symlink } from "node:fs/promises";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { ACTOR, AGENT, API } from "../src/protocol.ts";
import { loadProject } from "../src/project/project.ts";
import { stateFolder } from "../src/project/state.ts";
import { dev } from "../src/serve/dev.ts";
import { VERSIONS } from "./site-versions.ts";

const LIENZO = path.join(import.meta.dirname, "..");
const DEMO = path.join(LIENZO, "../demo");
const OUT = path.join(LIENZO, "../../apps/site/src/pictures");
const COPY = path.join(LIENZO, ".tmp/site-pictures");

const WINDOW = { width: 1440, height: 960 };
const WEBP_QUALITY = 86;

type Box = { x: number; y: number; width: number; height: number };
type Frame = { id: string; path: string; width: number; height: number };

const SHOP: Frame = { id: "shop", path: "/", width: 1280, height: 800 };
const PHONE: Frame = { id: "phone", path: "/", width: 390, height: 844 };
const STUDIO: Frame = { id: "studio", path: "/studio", width: 1280, height: 800 };

// In the workspace, so that it resolves React, and a git of its own, so that
// the canvas compares with its start. Its packages are linked one by one, which
// leaves Vite a cache of its own.
async function copyDemo() {
  await removeCopy();
  await cp(DEMO, COPY, {
    recursive: true,
    filter: (source) => !/node_modules|dist|\.lienzo/.test(path.relative(DEMO, source)),
  });

  await mkdir(path.join(COPY, "node_modules"));
  for (const name of await readdir(path.join(DEMO, "node_modules"))) {
    if (name.startsWith(".")) continue;
    await symlink(path.join(DEMO, "node_modules", name), path.join(COPY, "node_modules", name));
  }

  await git("init");
  await git("add", ".");
  await git("-c", "user.name=lienzo", "-c", "user.email=demo@localhost", "commit", "-m", "start");
}

// Its notes are kept outside it, and would show in the next drawing.
async function removeCopy() {
  await rm(COPY, { recursive: true, force: true });
  await rm(stateFolder(COPY), { recursive: true, force: true });
}

const git = (...args: string[]) => Bun.$`git -C ${COPY} ${args}`.quiet().text();

await copyDemo();
const running = await dev(await loadProject(COPY), 0);
const browser = await chromium.launch({ channel: "chrome" });

async function open(frames: Frame[]): Promise<Page> {
  const page = await browser.newPage({ viewport: WINDOW, deviceScaleFactor: 2 });
  await page.addInitScript((list) => {
    if (top === window) localStorage.setItem("lienzo.frames", JSON.stringify(list));
  }, frames);
  await page.goto(running.canvas);
  for (const { id } of frames) await inside(page, id).locator("h1").first().waitFor();

  return page;
}

const inside = (page: Page, frame: string) => page.frameLocator(`[data-frame="${frame}"] iframe`);

const settle = (page: Page) => page.waitForTimeout(700);

// Moves the canvas until a frame's page starts at a point, at this zoom.
async function look(page: Page, frame: string, to: { x: number; y: number; zoom: number }) {
  const wheel = (event: WheelEventInit) =>
    page.locator(".linen").evaluate(async (surface, init) => {
      surface.dispatchEvent(new WheelEvent("wheel", { cancelable: true, ...init }));
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    }, event);
  const drawn = page.locator(`[data-frame="${frame}"] iframe`);

  const { width } = (await drawn.boundingBox())!;
  const zoom = width / (await drawn.evaluate((iframe: HTMLElement) => iframe.offsetWidth));
  await wheel({ ctrlKey: true, deltaY: -200 * Math.log(to.zoom / zoom) });

  const now = (await drawn.boundingBox())!;
  await wheel({ deltaX: now.x - to.x, deltaY: now.y - to.y });
}

async function draw(page: Page, name: string, box: Box = { x: 0, y: 0, ...WINDOW }) {
  await page.mouse.move(WINDOW.width - 1, WINDOW.height - 1);
  await settle(page);

  const chrome = await page.context().newCDPSession(page);
  const { data } = await chrome.send("Page.captureScreenshot", {
    format: "webp",
    quality: WEBP_QUALITY,
    clip: { ...box, scale: 1 },
  });
  await Bun.write(path.join(OUT, `${name}.webp`), Buffer.from(data, "base64"));
}

async function run(name: string, params: Record<string, string>, agent?: string) {
  const answer = await fetch(new URL(`${API}run`, running.canvas), {
    method: "POST",
    headers: agent ? { [ACTOR]: "agent", [AGENT]: agent } : {},
    body: JSON.stringify({ name, params }),
  });
  const result = (await answer.json()) as { ok: boolean; reason?: string };
  if (!result.ok) throw new Error(`${name}: ${result.reason}`);
}

async function lineOf(file: string, text: string): Promise<string> {
  const lines = (await Bun.file(path.join(COPY, file)).text()).split("\n");
  const line = lines.findIndex((one) => one.includes(text));
  if (line < 0) throw new Error(`${file} does not hold ${text}`);

  return `${file}:${line + 1}:${lines[line]!.indexOf("<") + 1}`;
}

// Waits until an edit wrote this text in the source.
async function written(text: string) {
  const end = Date.now() + 5_000;
  while (!(await git("diff", "--unified=0")).includes(text)) {
    if (Date.now() > end) throw new Error(`the source never held ${text}`);
    await Bun.sleep(100);
  }
}

// The site prints the class beside each picture, so the drawing fails when the
// canvas writes another one.
const SIZES = { 36: "text-4xl", 60: "text-6xl", 72: "text-7xl" };
const PHONE_TOP: Box = { x: 690, y: 84, width: 430, height: 560 };

// The headline under edit, on a phone and on a desktop, with its values.
async function edit() {
  const page = await open([SHOP, PHONE]);
  await look(page, "phone", { x: 720, y: 124, zoom: 0.94 });
  await inside(page, "phone").locator("h1").click();
  await draw(page, "edit");
  await draw(page, "size-48", PHONE_TOP);

  const size = page.locator("[data-inspector]").getByRole("textbox", { name: "font-size" });
  for (const [px, name] of Object.entries(SIZES)) {
    await size.fill(`${px}px`);
    await size.press("Enter");
    await written(`<h1 className="font-display ${name} leading-none tracking-tight md:text-8xl">`);
    await draw(page, `size-${px}`, PHONE_TOP);
  }
  await git("checkout", ".");
  await page.close();
}

// Two notes: one an agent works on, and one it answered.
async function notes() {
  const chart = await lineOf("src/pages/Studio.tsx", "bg-ink p-7");
  const order = await lineOf("src/pages/Studio.tsx", "<Button>Add an order");
  const page = await open([STUDIO]);
  const add = (at: string, text: string) =>
    run("note.add", {
      elements: JSON.stringify([{ at, index: 0 }]),
      text,
      page: STUDIO.path,
      width: String(STUDIO.width),
      height: String(STUDIO.height),
    });

  await add(chart, "Show last week beside this one, in a lighter colour.");
  await add(order, "Can this open a form in place, not on a new page?");
  await run("note.take", { id: "2" }, "Claude");
  await run(
    "note.reply",
    { id: "2", text: "Yes. Should it ask for the paper size too, or keep the studio's default?" },
    "Claude",
  );
  await run("note.take", { id: "1" }, "Claude");
  await fetch(new URL(`${API}working`, running.canvas), {
    method: "POST",
    headers: { [ACTOR]: "agent", [AGENT]: "Claude" },
    body: JSON.stringify({ note: 1, doing: "Editing Studio.tsx" }),
  });

  await page.getByRole("tab", { name: "Notes" }).click();
  await look(page, "studio", { x: 340, y: 124, zoom: 0.62 });
  await draw(page, "notes", { x: 0, y: 44, width: 1152, height: 640 });
  await page.close();
}

// One token in three values, on every page that uses it.
async function tokens() {
  const page = await open([SHOP, PHONE, STUDIO]);
  await page.setViewportSize({ width: 2000, height: 900 });
  await page.getByRole("tab", { name: "Tokens" }).click();
  await look(page, "shop", { x: 336, y: 116, zoom: 0.4 });

  const values = { rose: "#f4b8a4", ochre: "#e3ac3f", sage: "#a9c4a0" };
  for (const [name, value] of Object.entries(values)) {
    await run("token.set", { name: "--color-blossom", value });
    await draw(page, `token-${name}`, { x: 0, y: 44, width: 1600, height: 440 });
  }
  await git("checkout", ".");
  await page.close();
}

// The versions an agent wrote of the top of the shop, side by side.
async function versions() {
  const home = path.join(COPY, "src/pages/Home.tsx");
  const source = await Bun.file(home).text();
  const page = await open([PHONE]);
  await page.setViewportSize({ width: 2200, height: 1000 });

  await Bun.write(home, VERSIONS(source));
  await page.getByRole("button", { name: "Compare" }).click();
  await settle(page);
  await look(page, "phone", { x: 330, y: 150, zoom: 0.86 });
  await page.keyboard.press("Escape");
  await settle(page);
  await draw(page, "versions", { x: 302, y: 44, width: 1608, height: 860 });
  await git("checkout", ".");
  await page.close();
}

// The notes stay on the canvas once written, so they are drawn last.
const pictures = { edit, tokens, versions, notes };
const wanted = process.argv.slice(2);

try {
  for (const [name, picture] of Object.entries(pictures)) {
    if (wanted.length === 0 || wanted.includes(name)) await picture();
  }
} finally {
  await browser.close();
  await running.close();
  await removeCopy();
}
process.exit(0);
