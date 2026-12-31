import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Locator } from "playwright-core";
import { openCanvas, save, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;

const paddingTop = (element: Element) => getComputedStyle(element).paddingTop;

beforeAll(async () => {
  canvas = await openCanvas("astro");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// The page's stylesheet is plain: no Tailwind, and no CSS module.
test("a style field opens an @media block in the plain rule it names, and undo takes it back", async () => {
  const { page, root } = canvas;
  const file = path.join(root, "src/style.css");
  const inspector = page.locator("[data-inspector]");
  const [phone, wide] = [0, 1].map((at) =>
    page.frameLocator("iframe").nth(at).locator("#card"),
  ) as [Locator, Locator];
  // Astro may be reloading the page.
  const paddings = async () =>
    [await phone.evaluate(paddingTop), await wide.evaluate(paddingTop)].join(" ");
  const shows = (values: string) =>
    until(async () => (await paddings().catch(() => "")) === values);

  const before = `${await Bun.file(file).text()}\n.card:hover {\n  opacity: 0.9;\n}\n\nsection {\n  margin: 0;\n}\n`;
  await save(file, before);
  await canvas.reload();

  await wide.click({ position: { x: 2, y: 2 } });
  await inspector.locator("[data-writes]", { hasText: /^\.card$/ }).waitFor();

  await inspector.getByRole("radio", { name: "From 1280 px" }).click();
  const field = inspector.locator("input[name=style-padding-top]");
  await field.fill("20px");
  await field.blur();

  const block =
    "@media (min-width: 1280px) {\n  .card {\n    padding-top: 20px;\n    padding-bottom: 20px;\n  }\n}\n";
  const start = ".card {\n  padding: 8px;\n}\n";
  await until(async () => (await Bun.file(file).text()) !== before);
  expect(await Bun.file(file).text()).toBe(before.replace(start, `${start}\n${block}`));
  await shows("8px 20px");

  await page.getByRole("button", { name: "Undo" }).click();
  await until(async () => (await Bun.file(file).text()) === before);
}, 30_000);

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
