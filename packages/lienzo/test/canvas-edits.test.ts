// The edits the keys and menus make: copy, paste and cut, a copied style, a
// wrap, an insert, and an image pasted as a file of the project.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import { PNG } from "pngjs";
import {
  alsoSelected,
  bind,
  centreOf,
  clearSelection,
  framesShow,
  inspector,
  openCanvas,
  phone,
  reload,
  source,
  sourceBecomes,
  start,
  tree,
  until,
  type Canvas,
} from "./canvas.ts";

let canvas: Canvas;
let root: string;
let page: Page;

beforeAll(async () => {
  canvas = await openCanvas("react");
  ({ root, page } = canvas);
  bind(canvas);
}, 60_000);

afterAll(() => canvas?.close(), 60_000);

afterEach(async () => {
  await clearSelection();
  expect(tree()).toEqual({ head: start, status: "" });
});

test("a copied element is pasted after another or inside it, and a cut one moves", async () => {
  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  const before = await source();
  const plain = /<p id="plain">.*<\/p>/.exec(before)![0];
  const brand = /<p id="brand"[^]*?<\/p>/.exec(before)![0];
  const undo = page.getByRole("button", { name: "Undo" });

  // The paste is asked for before the copy was read.
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await sourceBecomes(before.replace(plain, `${plain}\n      ${plain}`));
  await inspector().getByText("src/App.tsx:19:7").waitFor();
  await page.keyboard.press("Control+z");
  await sourceBecomes(before);
  await inspector().getByText("src/App.tsx:18:7").waitFor();

  await page.keyboard.press("Shift+Enter");
  await inspector().getByText("<main>").waitFor();
  await page.keyboard.press("Control+Shift+v");
  await sourceBecomes(before.replace("\n    </main>", `\n      ${plain}\n    </main>`));
  await phone().locator("#plain").nth(1).waitFor();
  await undo.click();
  await sourceBecomes(before);
  await phone().locator("#plain").nth(1).waitFor({ state: "detached" });

  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  await page.keyboard.press("Control+x");
  await sourceBecomes(before.replace(`      ${plain}\n`, ""));
  await phone().locator("#plain").waitFor({ state: "detached" });
  await phone().locator("#brand").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  await page.keyboard.press("Control+v");
  await sourceBecomes(
    before.replace(`      ${plain}\n`, "").replace(brand, `${brand}\n      ${plain}`),
  );
  await undo.click();
  await undo.click();
  await sourceBecomes(before);
  await reload();
}, 60_000);

test("a copied style reaches a class list and a stylesheet rule as one undo step", async () => {
  const before = await source();
  const sheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const sheetBefore = await sheet();

  await phone().locator("#save").click();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  await page.keyboard.press("Control+Alt+c");
  await page.getByText("Style copied").waitFor();

  await phone().locator("#plain").click();
  await phone()
    .locator("#module")
    .click({ modifiers: ["Shift"] });
  await alsoSelected().waitFor();
  await page.keyboard.press("Control+Alt+v");
  await sourceBecomes(
    before.replace(
      `<p id="plain">`,
      `<p className="rounded bg-slate-900 p-2 text-white md:p-3" id="plain">`,
    ),
  );
  await framesShow("#module", "paddingTop", "8px");
  await framesShow("#module", "color", "rgb(255, 255, 255)");

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await sourceBecomes(sheetBefore, sheet);
  await reload();
}, 60_000);

test("Alt+↓ moves an element past its next sibling, and Move up moves it back", async () => {
  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  const before = await source();
  const plain = /\n {6}<p id="plain">.*<\/p>/.exec(before)![0];
  const brand = /\n {6}<p id="brand"[^]*?<\/p>/.exec(before)![0];

  await page.keyboard.press("Alt+ArrowDown");
  await inspector().getByText("src/App.tsx:21:7").waitFor();
  await phone().locator("#brand + #plain").waitFor();
  expect(await source()).toBe(before.replace(plain + brand, brand + plain));

  await inspector().getByRole("button", { name: "Move up" }).click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  await phone().locator("#plain + #brand").waitFor();
  expect(await source()).toBe(before);
}, 60_000);

test("a wrapper and a new element are selected as they land, and undo takes them out", async () => {
  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  const before = await source();
  const plain = /<p id="plain">.*<\/p>/.exec(before)![0];
  const tag = inspector().locator("input[name=tag]");

  await tag.fill("section");
  await inspector().getByRole("button", { name: "Wrap", exact: true }).click();
  await phone().locator("section > #plain").waitFor();
  await inspector().getByText("<section>", { exact: true }).waitFor();
  expect(await source()).toBe(
    before.replace(plain, `<section>\n        ${plain}\n      </section>`),
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await inspector().getByText("<p>", { exact: true }).waitFor();
  expect(await source()).toBe(before);

  await tag.fill("p");
  await inspector().getByRole("button", { name: "Insert after" }).click();
  await inspector().getByText("src/App.tsx:19:7").waitFor();
  const text = inspector().locator("textarea[name=text]");
  await text.fill("Nuevo");
  await text.blur();
  await phone().locator("#plain + p").getByText("Nuevo").waitFor();
  expect(await source()).toBe(before.replace(plain, `${plain}\n      <p>Nuevo</p>`));

  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  expect(await source()).toBe(before);
}, 60_000);

test("a component is dragged from the Insert tab onto a page, or put after the selection", async () => {
  const start = await source();
  const undo = page.getByRole("button", { name: "Undo" });
  const badge = page.locator("[data-insert] button", { hasText: "src/Badge.tsx" });
  const landing = page.locator("[data-landing]");

  await page.getByRole("tab", { name: "Insert" }).click();
  await page.locator("input[name=insert]").fill("badge.tsx");
  await badge.waitFor();
  expect(await page.locator("[data-insert] button", { hasText: "src/" }).count()).toBe(1);

  const drag = async () => {
    await badge.hover();
    await page.mouse.down();
    const to = await centreOf(phone().locator("#plain"));
    await page.mouse.move(to.x, to.y + 2, { steps: 5 });
    await landing.getByText("src/App.tsx").waitFor();
  };

  await drag();
  await page.keyboard.press("Escape");
  await landing.waitFor({ state: "detached" });
  await page.mouse.up();
  expect(await source()).toBe(start);

  await drag();
  await page.mouse.up();
  const drawn = phone().locator("[data-lz^='src/Badge.tsx']", { hasText: "Badge" });
  await drawn.waitFor();
  const placed = await source();
  expect(placed).toMatch(/<p id="plain">No classes yet<\/p>\s*<Badge>Badge<\/Badge>/);
  expect(placed).toMatch(/^import \{ Badge \} from "\.\/Badge(\.tsx)?";$/m);

  // The new tag is selected, so its props are the ones shown.
  await page.locator("[data-selection]", { hasText: /^span / }).waitFor();
  await page.locator("[data-component] select[name=tone]").waitFor();
  await undo.click();
  await sourceBecomes(start);
  // Until the page redraws, its locations are those of the longer file.
  await drawn.waitFor({ state: "detached" });

  await phone().locator("#plain").click();
  await badge.click();
  await sourceBecomes(placed);
  await undo.click();
  await sourceBecomes(start);
  await page.getByRole("tab", { name: "Layers" }).click();
}, 60_000);

test("an image pasted at the canvas becomes a file of the project, with a text for who cannot see it", async () => {
  const start = await source();
  const undo = page.getByRole("button", { name: "Undo" });
  // The project has no image yet, so this one goes where the site serves it.
  const file = path.join(root, "public/red-dot.png");
  const dot = PNG.sync.write(new PNG({ width: 8, height: 6 })).toString("base64");
  await phone().locator("#plain").click();
  await inspector().waitFor();

  await page.evaluate((content) => {
    const data = new DataTransfer();
    const bytes = Uint8Array.from(atob(content), (one) => one.charCodeAt(0));
    data.items.add(new File([bytes], "Red Dot.png", { type: "image/png" }));
    const paste = { clipboardData: data, bubbles: true, cancelable: true };
    document.body.dispatchEvent(new ClipboardEvent("paste", paste));
  }, dot);

  // The page draws the file, so its address is one the dev server answers.
  const drawn = phone().locator("img[src*=red-dot]");
  await drawn.waitFor();
  await until(() => drawn.evaluate((image: HTMLImageElement) => image.naturalWidth > 0));
  expect(Buffer.from(await Bun.file(file).arrayBuffer()).toString("base64")).toBe(dot);
  const placed = await source();

  await inspector().locator("[data-picture]", { hasText: "red-dot.png" }).waitFor();
  await inspector().locator("input[name=alt]").fill("A red dot");
  await page.keyboard.press("Enter");
  await until(async () => (await source()).includes(`alt="A red dot"`));

  await undo.click();
  await sourceBecomes(placed);
  await undo.click();
  await sourceBecomes(start);
  await until(async () => !(await Bun.file(file).exists()));
}, 60_000);
