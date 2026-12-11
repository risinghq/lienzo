import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("astro");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// `#card` is an Astro component's element, which renders on the server only:
// Astro reloads the page when the file changes.
test("a class added to an Astro component's element lands in source and in the frame", async () => {
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const inspector = page.locator("[data-inspector]");

  // The padding is the card's own: its center is its paragraph.
  await frame.locator("#card").click({ position: { x: 2, y: 2 } });
  await inspector.getByText("src/components/Card.astro:5:1").waitFor();

  const field = inspector.locator("input[name=class]");
  await field.fill("roomy");
  await field.press("Enter");

  await page.waitForFunction(() => {
    const card = document.querySelector("iframe")?.contentDocument?.querySelector("#card");
    return card !== null && card !== undefined && getComputedStyle(card).paddingTop === "32px";
  });
  expect(await Bun.file(path.join(root, "src/components/Card.astro")).text()).toContain(
    `<section id="card" class="card roomy">`,
  );
}, 30_000);
