import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("storybook");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// Storybook draws the story with its own preview, and lienzo's plugin stamps
// the component, so an edit lands in the component's file.
test("a story picked in the toolbar frames alone and takes an edit", async () => {
  const { page, root } = canvas;
  const inspector = page.locator("[data-inspector]");

  await page.getByRole("button", { name: "Add frame" }).click();
  await page.getByLabel("Story").selectOption({ label: "Button / Wide" });
  expect(await page.getByLabel("Page path").inputValue()).toBe(
    "/iframe.html?id=button--wide&viewMode=story",
  );
  await page.getByRole("button", { name: "Phone 390" }).click();

  const frame = page.frameLocator('iframe[src^="/iframe.html"]');
  await frame.getByText("Guardar todo").click();
  await inspector.getByText("src/Button.tsx:3:5").waitFor();

  const field = inspector.locator("input[name=class]");
  await field.fill("roomy");
  await field.press("Enter");

  await frame.locator("#button.roomy").waitFor();
  expect(await Bun.file(path.join(root, "src/Button.tsx")).text()).toContain(
    `className="button roomy"`,
  );
}, 60_000);

test("the Stories tab sets a story's arg in its stories file", async () => {
  const { page, root } = canvas;

  await page.getByRole("button", { name: "Add frame" }).click();
  await page.getByLabel("Story").selectOption({ label: "Button / Primary" });
  await page.getByRole("button", { name: "Phone 390" }).click();

  await page.getByRole("tab", { name: "Stories" }).click();
  const story = page.locator("[data-stories] section", { hasText: "Button / Primary" });
  const label = story.locator("input[name=label]");
  expect(await label.inputValue()).toBe("Guardar");

  await label.fill("Guardar ahora");
  await label.press("Tab");

  const frame = page.frameLocator('iframe[src*="id=button--primary"]');
  await frame.getByText("Guardar ahora").waitFor();
  expect(await Bun.file(path.join(root, "src/Button.stories.tsx")).text()).toContain(
    `export const Primary: Story = { args: { label: "Guardar ahora" } };`,
  );
}, 60_000);
