import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Locator, Page } from "playwright-core";
import { openCanvas, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;
let ana: Page;
let ben: Page;

beforeAll(async () => {
  canvas = await openCanvas("react");
  ana = canvas.page;
  // Another browser context, so the names they keep are apart.
  const context = await ana
    .context()
    .browser()!
    .newContext({
      viewport: { width: 1100, height: 800 },
    });
  ben = await context.newPage();
  ben.setDefaultTimeout(20_000);
  await ben.goto(`${ana.url()}?name=Ben`);
  await ana.getByRole("button", { name: "People, 1 here with you" }).waitFor();
  await ben.getByRole("button", { name: "People, 1 here with you" }).waitFor();
}, 60_000);

afterAll(async () => {
  await canvas?.close();
});

const wide = (page: Page) => page.frameLocator('[data-frame="b"] iframe');

async function middleOf(element: Locator) {
  const { x, y, width, height } = (await element.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
}

test("a pointer shows on the same element of the other screen, at its own zoom", async () => {
  await wide(ben).locator("#save").hover();
  const pointer = ana.locator("[data-person-pointer]");
  await pointer.getByText("Ben").waitFor();

  const there = await middleOf(wide(ana).locator("#save"));
  await until(async () => {
    const { x, y } = (await pointer.boundingBox())!;
    return Math.abs(x - there.x) < 2 && Math.abs(y - there.y) < 2;
  });
}, 30_000);

test("a person's selection shows, and their name can be changed", async () => {
  await wide(ben).locator("#save").click();
  await ana.locator("[data-person-selection]").waitFor();

  await ben.getByRole("button", { name: "People, 1 here with you" }).click();
  await ben.getByLabel("Your name").fill("Benita");
  await ben.keyboard.press("Enter");

  await ana.getByRole("button", { name: "People, 1 here with you" }).click();
  await ana.getByRole("button", { name: "Go to Benita" }).waitFor();
}, 30_000);

test("a person who leaves is gone from the canvas", async () => {
  await ben.context().close();

  await until(async () => (await ana.locator("[data-person-selection]").count()) === 0);
  expect(await ana.getByRole("button", { name: /^People/ }).count()).toBe(0);
}, 30_000);
