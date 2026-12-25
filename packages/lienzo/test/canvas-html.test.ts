import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("html");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

const written = (file: string) => Bun.file(path.join(canvas.root, file)).text();

test("a class added to a page's element lands in the file and in the frame", async () => {
  const { page } = canvas;
  const inspector = page.locator("[data-inspector]");

  await page.frameLocator("iframe").first().locator("#title").click();
  await inspector.getByText("index.html:15:5").waitFor();

  const field = inspector.locator("input[name=class]");
  await field.fill("roomy");
  await field.press("Enter");

  await page.waitForFunction(() => {
    const title = document.querySelector("iframe")?.contentDocument?.querySelector("#title");
    return title !== null && title !== undefined && getComputedStyle(title).paddingTop === "32px";
  });
  expect(await written("index.html")).toContain(`<h1 class="roomy" id="title">Fresh bread</h1>`);
}, 30_000);

test.each([
  // First, because the next case adds a line above this element.
  {
    name: "a stylesheet the page links",
    element: "#breads",
    at: "index.html:17:5",
    file: "style.css",
    rule: "ul {\n  line-height: 1.5;\n  letter-spacing: 2px;\n}",
  },
  {
    name: "the page's style block",
    element: "#offer",
    at: "index.html:16:5",
    file: "index.html",
    rule: "        color: rgb(120, 40, 10);\n        letter-spacing: 2px;\n      }",
  },
])(
  "a declaration is added to a rule of $name",
  async ({ element, at, file, rule }) => {
    const { page } = canvas;
    const inspector = page.locator("[data-inspector]");

    const box = page.frameLocator("iframe").first().locator(element);
    await box.click({ position: { x: 4, y: 4 } });
    await inspector.getByText(at).waitFor();

    const add = inspector.locator("input[name=declaration]");
    await add.fill("letter-spacing: 2px;");
    await add.press("Enter");

    await page.waitForFunction((selector) => {
      const node = document.querySelector("iframe")?.contentDocument?.querySelector(selector);
      return node !== null && node !== undefined && getComputedStyle(node).letterSpacing === "2px";
    }, element);
    expect(await written(file)).toContain(rule);
  },
  30_000,
);
