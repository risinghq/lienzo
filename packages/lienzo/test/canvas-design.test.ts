import { afterEach, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, until, type Canvas } from "./canvas.ts";

let canvas: Canvas | undefined;

afterEach(async () => {
  await canvas?.close();
  canvas = undefined;
}, 20_000);

test("a typed value that equals a token is offered as the token", async () => {
  canvas = await openCanvas("react");
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();

  await frame.locator("#module").click();
  const color = page.locator('input[name="color"]');
  await color.fill("rgb(15, 23, 42)");
  await color.press("Enter");
  await page.getByRole("button", { name: "Use --color-brand" }).click();
  await until(async () => (await stylesheet()).includes("color: var(--color-brand)"));

  const padding = page.locator('input[name="padding"]');
  await padding.fill("1.5rem");
  await padding.press("Enter");
  const offer = page.getByRole("button", { name: "Use --spacing-gutter" });
  await offer.waitFor();
  await frame.locator("#plain").click();
  await offer.waitFor({ state: "detached" });
  expect(await stylesheet()).toContain("padding: 1.5rem");
}, 60_000);

test("the design system shows where a token is used, and goes there", async () => {
  canvas = await openCanvas("react");
  const { page } = canvas;

  await page.getByRole("tab", { name: "Tokens" }).click();
  await page.getByRole("button", { name: "Open the design system" }).click();
  const sheet = page.getByRole("dialog", { name: "Design system" });
  await sheet.locator('button[title="--color-brand"]').click();
  await sheet.getByText("Used in 1 place in 1 file").waitFor();
  await sheet.getByRole("button", { name: "<p>" }).click();

  await sheet.waitFor({ state: "hidden" });
  await page
    .getByText(/src\/App\.tsx:19:7/)
    .first()
    .waitFor();
}, 60_000);
