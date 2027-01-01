// What the canvas is left with when something it waits for never comes: an
// answer, a frame, or the end of a drag.
import { afterAll, beforeAll, beforeEach, test } from "bun:test";
import path from "node:path";
import { openCanvas, save, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("react");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

beforeEach(() => canvas.page.keyboard.press("Escape"));

const RUN = "**/__lienzo/api/run";

const phone = () => canvas.page.frameLocator("iframe").first();
const frames = () => canvas.page.locator("[data-frame]");
const paddingField = () => canvas.page.locator("input[name=style-padding-top]");
const sourceFile = () => path.join(canvas.root, "src/App.tsx");
const source = () => Bun.file(sourceFile()).text();
const topPadding = () =>
  phone()
    .locator("#save")
    .evaluate((node) => getComputedStyle(node).paddingTop);

async function writePadding(value: string) {
  await paddingField().fill(value);
  await canvas.page.keyboard.press("Enter");
}

test("an edit that gets no answer says so, and the next one works", async () => {
  const { page } = canvas;
  await phone().locator("#save").click();
  await paddingField().waitFor();
  const before = await topPadding();

  await page.route(RUN, (route) => route.abort());
  await writePadding("20px");
  await page.getByText("lienzo did not answer").waitFor();
  await until(async () => (await topPadding()) === before);

  await page.unroute(RUN);
  await writePadding("20px");
  await until(async () => (await topPadding()) === "20px");
  await page.getByText("lienzo did not answer").waitFor({ state: "detached" });

  await page.getByRole("button", { name: "Undo" }).click();
  await until(async () => (await topPadding()) === before);
}, 30_000);

test("a frame deleted during its edit does not stop the canvas from reading the source", async () => {
  const { page } = canvas;
  const original = await source();
  await phone().locator("#save").click();
  await paddingField().waitFor();

  const held = Promise.withResolvers<void>();
  const asked = Promise.withResolvers<void>();
  await page.route(RUN, async (route) => {
    asked.resolve();
    await held.promise;
    await route.continue();
  });
  await writePadding("20px");
  await asked.promise;

  const count = await frames().count();
  await page.locator("[data-frame-name]").first().click();
  await page.keyboard.press("Delete");
  await until(async () => (await frames().count()) === count - 1);
  await page.unroute(RUN, { behavior: "ignoreErrors" }).catch(() => {});
  held.resolve();
  await until(async () => (await source()) !== original);

  await phone().locator("#plain").click();
  const text = page.locator("textarea[name=text]");
  await text.waitFor();
  const shown = await text.inputValue();
  await save(sourceFile(), (await source()).replace(shown, "Written outside"));
  await until(async () => (await text.inputValue()) === "Written outside");

  await save(sourceFile(), original);
  await until(async () => (await text.inputValue()) === shown);
}, 30_000);

test("a page that loads again during a drag ends the drag", async () => {
  const { page } = canvas;
  const swept = page.locator("[data-sweep]");
  const first = (await phone().locator("#save").boundingBox())!;
  const last = (await phone().locator("#brand").boundingBox())!;

  await page.mouse.move(first.x + 150, first.y + 2);
  await page.mouse.down();
  await page.mouse.move(last.x + 5, last.y + last.height - 2, { steps: 5 });
  await swept.waitFor();

  await phone()
    .locator("body")
    .evaluate(() => location.reload());
  await swept.waitFor({ state: "detached", timeout: 10_000 });
  await page.mouse.up();
}, 30_000);
