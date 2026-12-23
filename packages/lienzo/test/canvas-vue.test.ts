import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("vue");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// `#card` is the root element of a child component, which Vue updates in
// place when its file changes.
test("a class added to a Vue component's element lands in source and in the frame", async () => {
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const inspector = page.locator("[data-inspector]");

  await frame.locator("#card").click();
  await inspector.getByText("src/Card.vue:6:3").waitFor();

  const field = inspector.locator("input[name=class]");
  await field.fill("roomy");
  await field.press("Enter");

  await page.waitForFunction(() => {
    const card = document.querySelector("iframe")?.contentDocument?.querySelector("#card");
    return card !== null && card !== undefined && getComputedStyle(card).paddingTop === "32px";
  });
  expect(await Bun.file(path.join(root, "src/Card.vue")).text()).toContain(
    `<section id="card" class="card roomy">`,
  );
}, 30_000);

// The dropped tag has no element of its own in the page, so what it drew is
// found by the mark on the tag.
test("a Vue component dragged onto a page is imported, drawn and outlined", async () => {
  const { page, root } = canvas;
  const app = path.join(root, "src/App.vue");
  const before = await Bun.file(app).text();
  const frame = page.frameLocator("iframe").first();
  const save = frame.locator("#save");

  await page.getByRole("tab", { name: "Insert" }).click();
  await page.locator("[data-insert] button", { hasText: "src/Card.vue" }).hover();
  await page.mouse.down();
  const box = (await save.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2, { steps: 5 });
  await page.locator("[data-landing]").getByText("src/App.vue").waitFor();
  await page.mouse.up();

  const placed = frame.locator("#card", { hasText: "Title" });
  await placed.waitFor();
  expect(await Bun.file(app).text()).toBe(
    before.replace("</button>\n", `</button>\n    <Card title="Title" />\n`),
  );
  await page.locator("[data-selection]", { hasText: /^section / }).waitFor();

  await page.getByRole("button", { name: "Undo" }).click();
  await placed.waitFor({ state: "detached" });
  expect(await Bun.file(app).text()).toBe(before);
}, 30_000);

// The compiler serves `h1[data-v-…]` from the component's second block; the
// rule is the `h1` that block writes.
test("a Vue component's scoped rule is found in the page and written in its style block", async () => {
  const { page, root } = canvas;
  const inspector = page.locator("[data-inspector]");

  await page.frameLocator("iframe").first().locator("#title").click();
  await inspector.getByText("src/App.vue", { exact: true }).waitFor();

  const add = inspector.locator("input[name=declaration]");
  await add.fill("letter-spacing: 2px;");
  await add.press("Enter");

  await page.waitForFunction(() => {
    const title = document.querySelector("iframe")?.contentDocument?.querySelector("#title");
    return title !== null && title !== undefined && getComputedStyle(title).letterSpacing === "2px";
  });
  expect(await Bun.file(path.join(root, "src/App.vue")).text()).toContain(
    "<style scoped>\nh1 {\n  font-size: 24px;\n  letter-spacing: 2px;\n}\n</style>",
  );
}, 30_000);
