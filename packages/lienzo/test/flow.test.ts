import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;
let page: Page;

beforeAll(async () => {
  canvas = await openCanvas("react");
  ({ page } = canvas);
}, 60_000);

afterAll(() => canvas?.close());

const phone = () => page.frameLocator("iframe").first();

// Waits until the panel lists n steps, then reads them.
async function stepsBecome(count: number): Promise<string[]> {
  const list = page.locator("[data-step]");
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; await Bun.sleep(50)) {
    if ((await list.count()) === count) break;
  }
  return list.allTextContents();
}

test("a recorded flow saves as a frame, and a taken name is refused with its reason", async () => {
  await page.getByRole("tab", { name: "Flujo" }).click();
  await page.getByRole("button", { name: "Grabar" }).click();
  await phone().locator("#save").click();
  await phone().locator("#save").click();
  expect(await stepsBecome(2)).toHaveLength(2);

  // The page acted on the clicks, and nothing was selected.
  expect(await phone().locator("#save").textContent()).toBe("Saved 2");

  await page.getByRole("button", { name: "Detener" }).click();
  await page.getByLabel("Nombre del frame").fill("twice");
  await page.getByRole("button", { name: "Guardar como frame" }).click();

  expect(await stepsBecome(0)).toEqual([]);

  const saved = JSON.parse(await Bun.file(path.join(canvas.root, "lienzo.json")).text());
  const frame = saved.frames.find((one: { id: string }) => one.id === "twice");
  expect(frame.path).toBe("/");
  expect(frame.steps.map((step: { do: string }) => step.do)).toEqual(["click", "click"]);

  await page.getByRole("button", { name: "Grabar" }).click();
  await phone().locator("#save").click();
  expect(await stepsBecome(1)).toHaveLength(1);
  await page.getByRole("button", { name: "Detener" }).click();
  await page.getByLabel("Nombre del frame").fill("twice");
  await page.getByRole("button", { name: "Guardar como frame" }).click();

  await page.getByText('already has a frame "twice"').first().waitFor();
  expect(await stepsBecome(1)).toHaveLength(1);
}, 120_000);
