import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("solid");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// The fixture renders on the server only, so the edit reaches the frame as a
// reload. `#card` is the root element of a component.
test("a class added to a Solid component's root lands in source and in the frame", async () => {
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const inspector = page.locator("[data-inspector]");

  await frame.locator("#card").click();
  await inspector.getByText("src/App.tsx:3:5").waitFor();

  const field = inspector.locator("input[name=class]");
  await field.fill("roomy");
  await field.press("Enter");

  // The frame holds no `#card` while it reloads.
  await page.waitForFunction(() => {
    const card = document.querySelector("iframe")?.contentDocument?.querySelector("#card");
    return card !== null && card !== undefined && getComputedStyle(card).paddingTop === "32px";
  });
  expect(await Bun.file(path.join(root, "src/App.tsx")).text()).toContain(
    `<section id="card" class="card roomy">`,
  );
}, 30_000);
