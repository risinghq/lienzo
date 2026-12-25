import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, save, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("svelte");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// `#card` is the root element of a child component, which Svelte updates in
// place when its file changes.
test("a class added to a Svelte component's element lands in source and in the frame", async () => {
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const inspector = page.locator("[data-inspector]");

  await frame.locator("#card").click();
  await inspector.getByText("src/Card.svelte:5:1").waitFor();

  const field = inspector.locator("input[name=class]");
  await field.fill("roomy");
  await field.press("Enter");

  await page.waitForFunction(() => {
    const card = document.querySelector("iframe")?.contentDocument?.querySelector("#card");
    return card !== null && card !== undefined && getComputedStyle(card).paddingTop === "32px";
  });
  expect(await Bun.file(path.join(root, "src/Card.svelte")).text()).toContain(
    `<section id="card" class="card roomy">`,
  );
}, 30_000);

// Svelte records which tag drew each node, at the tag's place in the stamped
// source.
test("a Svelte component dragged onto a page is imported, drawn and outlined", async () => {
  const { page, root } = canvas;
  const app = path.join(root, "src/App.svelte");
  const before = await Bun.file(app).text();
  const frame = page.frameLocator("iframe").first();
  const save = frame.locator("#save");

  await page.getByRole("tab", { name: "Insert" }).click();
  await page.locator("[data-insert] button", { hasText: "src/Card.svelte" }).hover();
  await page.mouse.down();
  const box = (await save.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2, { steps: 5 });
  await page.locator("[data-landing]").getByText("src/App.svelte").waitFor();
  await page.mouse.up();

  const placed = frame.locator("#card", { hasText: "Title" });
  await placed.waitFor();
  expect(await Bun.file(app).text()).toBe(
    before.replace("</button>\n", `</button>\n  <Card title="Title" />\n`),
  );
  await page.locator("[data-selection]", { hasText: /^section / }).waitFor();

  await page.getByRole("button", { name: "Undo" }).click();
  await placed.waitFor({ state: "detached" });
  expect(await Bun.file(app).text()).toBe(before);
}, 30_000);

// The compiler serves `h1.svelte-…`; the rule is the `h1` the component's
// style block writes.
test("a Svelte component's scoped rule is found in the page and written in its style block", async () => {
  const { page, root } = canvas;
  const inspector = page.locator("[data-inspector]");

  await page.frameLocator("iframe").first().locator("#title").click();
  await inspector.getByText("src/App.svelte", { exact: true }).waitFor();

  const add = inspector.locator("input[name=declaration]");
  await add.fill("letter-spacing: 2px;");
  await add.press("Enter");

  await page.waitForFunction(() => {
    const title = document.querySelector("iframe")?.contentDocument?.querySelector("#title");
    return title !== null && title !== undefined && getComputedStyle(title).letterSpacing === "2px";
  });
  expect(await Bun.file(path.join(root, "src/App.svelte")).text()).toContain(
    "  h1 {\n    font-size: 24px;\n    letter-spacing: 2px;\n  }",
  );
}, 30_000);

// With no class to write, a style field writes the element's last rule.
test("a style field writes the element's rule, not the later one of its ::after", async () => {
  const { page, root } = canvas;
  const app = path.join(root, "src/App.svelte");
  const inspector = page.locator("[data-inspector]");
  const drawn = `  h1::after {\n    content: "*";\n  }\n</style>`;
  await save(app, (await Bun.file(app).text()).replace("</style>", drawn));

  const title = page.frameLocator("iframe").first().locator("#title");
  await title.click();
  await inspector.getByText("h1::after", { exact: true }).waitFor();

  const padding = inspector.locator("input[name=style-padding-top]");
  await padding.fill("6px");
  await padding.blur();

  // The frame shows the padding before the file holds it.
  const written = () => Bun.file(app).text();
  await until(async () => / h1 \{[^}]*padding-top: 6px;/.test(await written()));
  expect(await written()).toContain(drawn);
}, 30_000);
