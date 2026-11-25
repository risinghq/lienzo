import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("storybook");
}, 60_000);

afterAll(() => canvas?.close());

// Storybook draws the story with its own preview, and lienzo's plugin stamps
// the component, so an edit lands in the component's file.
test("a story picked in the toolbar frames alone and takes an edit", async () => {
  const { page, root } = canvas;
  const inspector = page.locator("[data-inspector]");

  const picker = page.getByLabel("Historia");
  await picker.selectOption({ label: "Button / Wide" });
  expect(await page.getByLabel("Ruta de la página").inputValue()).toBe(
    "/iframe.html?id=button--wide&viewMode=story",
  );
  await page.getByRole("button", { name: "Añadir marco" }).click();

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
