import { afterAll, beforeAll, expect, test } from "bun:test";
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { chromium, type Browser, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import lienzo from "../src/serve/plugin.ts";

const repo = path.resolve(import.meta.dir, "..");
// Inside the repo, so the copy resolves the repo's node_modules.
const root = path.join(repo, ".tmp", `loop-${process.pid}`);
const app = path.join(root, "src/App.tsx");

let server: ViteDevServer;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  await mkdir(root, { recursive: true });
  await cp(path.join(repo, "fixture", "react"), root, { recursive: true });
  server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [lienzo(), react(), tailwindcss()],
  });
  await server.listen(0);
  browser = await chromium.launch({ channel: "chrome" });
  // Narrower than `md`, so the fixture's `md:p-3` stays out of the way.
  page = await browser.newPage({ viewport: { width: 600, height: 600 } });
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.waitForSelector("#save");
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
  await rm(root, { recursive: true, force: true });
});

async function run(...args: string[]) {
  const child = Bun.spawn(["bun", path.join(repo, "src/cli.ts"), ...args, "--root", root], {
    stdout: "pipe",
  });
  const out = await new Response(child.stdout).text();
  return { code: await child.exited, result: JSON.parse(out) };
}

const padding = (selector: string) =>
  page.$eval(selector, (node) => getComputedStyle(node).paddingTop);

test("a class set from the page's own location lands in source and on the page", async () => {
  const at = await page.getAttribute("#save", "data-lz");
  expect(at).toBe("src/App.tsx:11:7");
  expect(await padding("#save")).toBe("8px");
  await page.click("#save");
  await page.click("#save");

  const { code, result } = await run("class.set", "--at", at!, "--class", "p-8");
  expect(code).toBe(0);
  expect(result).toEqual({ ok: true, changed: ["src/App.tsx"] });
  expect(await Bun.file(app).text()).toContain(
    `className="rounded bg-slate-900 p-8 text-white md:p-3"`,
  );

  await page.waitForFunction(
    () => getComputedStyle(document.querySelector("#save")!).paddingTop === "32px",
  );
  // State survives, so this was a hot update and not a page load.
  expect(await page.textContent("#save")).toBe("Saved 2");
}, 30_000);

test("an element with no class gets one", async () => {
  const at = await page.getAttribute("#plain", "data-lz");
  const { result } = await run("class.set", "--at", at!, "--class", "pt-4");
  expect(result.ok).toBe(true);
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector("#plain")!).paddingTop === "16px",
  );
}, 30_000);

test("a computed class is refused and the file is untouched", async () => {
  const before = await Bun.file(app).text();
  const at = await page.getAttribute("h1", "data-lz");
  const { code, result } = await run("class.set", "--at", at!, "--class", "p-8");
  expect(code).toBe(1);
  expect(result).toEqual({ ok: false, reason: "className of <h1> is computed, not a literal" });
  expect(await Bun.file(app).text()).toBe(before);
}, 30_000);
