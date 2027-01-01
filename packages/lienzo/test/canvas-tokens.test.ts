// The Tokens panel: a token typed there lands in the stylesheet and the frame,
// a theme's value of a token is edited under it, and a dark frame opens.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  bind,
  clearSelection,
  framesShow,
  openCanvas,
  save,
  sourceBecomes,
  start,
  tree,
  until,
  type Canvas,
} from "./canvas.ts";

let canvas: Canvas;
let root: string;
let page: Page;

beforeAll(async () => {
  canvas = await openCanvas("react");
  ({ root, page } = canvas);
  bind(canvas);
}, 60_000);

afterAll(() => canvas?.close(), 60_000);

afterEach(async () => {
  await clearSelection();
  expect(tree()).toEqual({ head: start, status: "" });
});

test("a token typed in the panel lands in the stylesheet and in the frame", async () => {
  await page.getByRole("tab", { name: "Tokens" }).click();
  const field = page.locator(`[data-tokens] input[name="--color-brand"]`);
  expect(await field.inputValue()).toBe("#0f172a");

  await field.fill("#00ff00");
  await field.press("Escape");
  expect(await field.inputValue()).toBe("#0f172a");

  await field.fill("#ff0000");
  await field.press("Enter");

  await framesShow("#brand", "color", "rgb(255, 0, 0)");
  expect(await Bun.file(path.join(root, "src/style.css")).text()).toContain(
    "--color-brand: #ff0000;",
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLInputElement>(`[data-tokens] input[name="--color-brand"]`)
        ?.value === "#0f172a",
  );
}, 60_000);

test("a theme's value of a token is edited under the token", async () => {
  const file = path.join(root, "src/style.css");
  const original = await Bun.file(file).text();
  const themed = `${original}\n@media (prefers-color-scheme: light) {\n  :root {\n    --color-brand: #00aa00;\n  }\n}\n`;

  await page.getByRole("tab", { name: "Tokens" }).click();
  await save(file, themed);
  const row = page.locator("[data-theme-value]");
  await row.getByText("system light").waitFor();

  await row.locator("input[name^='--color-brand']").fill("#ff0000");
  await page.keyboard.press("Enter");
  await framesShow("#brand", "color", "rgb(255, 0, 0)");
  await sourceBecomes(themed.replace("#00aa00", "#ff0000"), () => Bun.file(file).text());

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(themed, () => Bun.file(file).text());
  await save(file, original);
  await row.waitFor({ state: "detached" });
}, 60_000);

test("a page opens in dark beside itself, and dark gets a value from there", async () => {
  const file = path.join(root, "src/style.css");
  const original = await Bun.file(file).text();
  const themed = `${original}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --color-brand: #00aa00;\n  }\n}\n\n.dark {\n  --spacing-gutter: 2rem;\n}\n`;
  const frames = page.locator("[data-frame]");
  const count = await frames.count();

  // Without it, Chrome tells every page the scheme the test asks for.
  await page.emulateMedia({ colorScheme: null });
  await save(file, themed);
  await page.getByRole("tab", { name: "Tokens" }).click();
  await page.locator("[data-theme-value]").first().waitFor();

  await frames.first().hover();
  await frames.first().getByRole("button", { name: "Open in dark" }).click();
  await until(async () => (await frames.count()) === count + 1);
  const dark = frames.nth(1);
  // Vite sends no update to a page that is still loading.
  await dark.locator("iframe").contentFrame().locator("html[data-hot]").waitFor();
  const brand = dark.locator("iframe").contentFrame().locator("#brand");
  const color = () => brand.evaluate((node) => getComputedStyle(node).color).catch(() => "");
  await until(async () => (await color()) === "rgb(0, 170, 0)");
  expect(
    await dark
      .locator("iframe")
      .contentFrame()
      .locator("html")
      .evaluate((node) => node.classList.contains("dark")),
  ).toBe(true);

  const missing = page.locator(
    "[data-theme-missing] input[name^='--color-brand']:not([type=color])",
  );
  await page.locator("[data-tokens]").getByText("brand", { exact: true }).hover();
  await page.getByRole("button", { name: "Add a value of --color-brand for dark" }).click();
  await missing.fill("#ff0000");
  await page.keyboard.press("Enter");
  await until(async () => (await color()) === "rgb(255, 0, 0)");
  await sourceBecomes(
    themed.replace("gutter: 2rem;", "gutter: 2rem;\n  --color-brand: #ff0000;"),
    () => Bun.file(file).text(),
  );

  await dark.getByLabel("Theme").selectOption("light");
  await until(async () => !["rgb(255, 0, 0)", "rgb(0, 170, 0)", ""].includes(await color()));

  await dark.hover();
  await dark.getByRole("button", { name: "Remove frame" }).click();
  await until(async () => (await frames.count()) === count);
  await save(file, original);
  await page.emulateMedia({ colorScheme: "light" });
}, 40_000);
