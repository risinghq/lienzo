import { afterAll, beforeAll, expect, test } from "bun:test";
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { loadProject } from "../src/project/project.ts";
import { dev } from "../src/serve/dev.ts";

const repo = path.resolve(import.meta.dir, "..");
const root = path.join(repo, ".tmp", `canvas-${process.pid}`);
const app = path.join(root, "src/App.tsx");
const source = () => Bun.file(app).text();

let running: Awaited<ReturnType<typeof dev>>;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  await mkdir(root, { recursive: true });
  await cp(path.join(repo, "fixture"), root, { recursive: true });
  running = await dev(await loadProject(root), 0);
  browser = await chromium.launch({ channel: "chrome" });
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(running.canvas);
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await running?.server.close();
  await rm(root, { recursive: true, force: true });
});

// The narrow frame, where the fixture's `md:` classes do not apply.
const phone = () => page.frameLocator("iframe").first();
const inspector = () => page.locator("[data-inspector]");
const padding = () =>
  phone()
    .locator("#save")
    .evaluate((node) => getComputedStyle(node).paddingTop);

test("a click in a frame selects the element and does not reach the page", async () => {
  await phone().locator("#save").click();
  await expect(inspector().getByText("<button>").waitFor()).resolves.toBeUndefined();
  expect(await inspector().getByText("src/App.tsx:11:7").count()).toBe(1);
  expect(await page.locator("[data-selection]").textContent()).toStartWith("button ");
  expect(await phone().locator("#save").textContent()).toBe("Saved 0");
}, 30_000);

test("a control writes the class to source and the frame shows it", async () => {
  await inspector().getByRole("button", { name: "8", exact: true }).first().click();
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("iframe")!.contentDocument!.querySelector("#save")!)
        .paddingTop === "32px",
  );
  expect(await source()).toContain(`className="rounded bg-slate-900 p-8 text-white md:p-3"`);
  await inspector().locator("[aria-pressed=true]", { hasText: "8" }).waitFor();
}, 30_000);

test("undo restores the file and the frame", async () => {
  await page.getByRole("button", { name: "Deshacer" }).click();
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("iframe")!.contentDocument!.querySelector("#save")!)
        .paddingTop === "8px",
  );
  expect(await padding()).toBe("8px");
  expect(await source()).toBe(await Bun.file(path.join(repo, "fixture/src/App.tsx")).text());
}, 30_000);

test("a computed class shows as not editable", async () => {
  await phone().locator("h1").click();
  await inspector().getByText("El código calcula las clases").waitFor();
  expect(await inspector().locator("input[name=class]").count()).toBe(0);
}, 30_000);

test("text typed in the inspector lands in source", async () => {
  await phone().locator("#plain").click();
  const field = inspector().locator("textarea[name=text]");
  await field.fill("Guardado");
  await field.blur();
  await phone().getByText("Guardado").waitFor();
  expect(await source()).toContain(`<p id="plain">Guardado</p>`);
}, 30_000);

test("a token typed in the panel lands in the stylesheet and in the frame", async () => {
  const field = page.locator(`[data-tokens] input[name="--color-brand"]`);
  expect(await field.inputValue()).toBe("#0f172a");

  await field.fill("#ff0000");
  await field.blur();

  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector("iframe")!.contentDocument!.querySelector("#brand")!)
        .color === "rgb(255, 0, 0)",
  );
  expect(await Bun.file(path.join(root, "src/style.css")).text()).toContain(
    "--color-brand: #ff0000;",
  );

  await page.getByRole("button", { name: "Deshacer" }).click();
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLInputElement>(`[data-tokens] input[name="--color-brand"]`)
        ?.value === "#0f172a",
  );
}, 30_000);

test("a CSS module rule edited in the inspector lands in the stylesheet and in the frame", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const styled = (property: "color" | "marginTop", value: string) =>
    page.waitForFunction(
      ([name, wanted]) => {
        const frame = document.querySelector("iframe")!.contentDocument!;
        return getComputedStyle(frame.querySelector("#module")!)[name] === wanted;
      },
      [property, value] as const,
    );

  await phone().locator("#module").click();
  await inspector().getByText("src/card.module.css").waitFor();
  expect(await inspector().getByText(".card", { exact: true }).count()).toBe(1);

  const original = await stylesheet();
  const field = inspector().locator("input[name=color]");
  expect(await field.inputValue()).toBe("#0f172a");
  await field.fill("");
  await field.pressSequentially("#ff0000");
  expect(await stylesheet()).toBe(original);
  await field.blur();

  await styled("color", "rgb(255, 0, 0)");
  expect(await stylesheet()).toBe(".card {\n  padding: 4px;\n  color: #ff0000;\n}\n");

  // One undo returns the original value: typing wrote no partial value.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await styled("color", "rgb(15, 23, 42)");
  expect(await stylesheet()).toBe(original);
  await page.getByRole("button", { name: "Rehacer" }).click();
  await styled("color", "rgb(255, 0, 0)");

  const add = inspector().locator("input[name=declaration]");
  await add.fill("margin-top: 12px;");
  await add.press("Enter");

  await styled("marginTop", "12px");
  expect(await stylesheet()).toBe(
    ".card {\n  padding: 4px;\n  color: #ff0000;\n  margin-top: 12px;\n}\n",
  );
  expect(await add.inputValue()).toBe("");
}, 30_000);
