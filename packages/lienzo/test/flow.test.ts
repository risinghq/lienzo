import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Page } from "playwright-core";
import { loadConfig } from "../src/project/settings.ts";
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
  await page.getByRole("tab", { name: "Flow" }).click();
  await page.getByRole("button", { name: "Record" }).click();
  await phone().locator("#save").click();
  await phone().locator("#save").click();
  expect(await stepsBecome(2)).toHaveLength(2);

  // The page acted on the clicks, and nothing was selected.
  expect(await phone().locator("#save").textContent()).toBe("Saved 2");

  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByLabel("Frame name").fill("twice");
  await page.getByRole("button", { name: "Save as frame" }).click();

  // A browser starts to play the steps, which a busy machine takes long over.
  const playing = page.getByRole("status").getByText("Playing the steps twice");
  await playing.waitFor();
  await playing.waitFor({ state: "detached", timeout: 60_000 });
  expect(await stepsBecome(0)).toEqual([]);

  const { frames } = await loadConfig(canvas.root);
  const frame = frames.find((one) => one.id === "twice")!;
  expect(frame.path).toBe("/");
  expect(frame.steps.map((step) => step.do)).toEqual(["click", "click"]);

  await page.getByRole("button", { name: "Open its frame" }).click();
  const opened = page.locator("[data-frame]").filter({
    has: page.locator("[data-frame-name]", { hasText: "twice" }),
  });
  const played = opened.locator("iframe").contentFrame().locator("#save");
  await played.getByText("Saved 2").waitFor();

  await page.getByRole("button", { name: "Record" }).click();
  await phone().locator("#save").click();
  expect(await stepsBecome(1)).toHaveLength(1);
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByLabel("Frame name").fill("twice");
  await page.getByRole("button", { name: "Save as frame" }).click();

  await page.getByText('already has a frame "twice"').first().waitFor();
  expect(await stepsBecome(1)).toHaveLength(1);
}, 120_000);
