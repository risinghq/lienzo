// What a pointer and the keys do to the selection: a click picks the element
// it is on, a drag sweeps, the keys walk the tree, and the menus that open.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  alsoSelected,
  bind,
  centreOf,
  clearSelection,
  elementAt,
  framesShow,
  gap,
  inspector,
  openCanvas,
  phone,
  reload,
  save,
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

test("the selection stays on its element when another editor changes the file", async () => {
  const before = await source();
  const app = path.join(root, "src/App.tsx");
  const place = inspector().getByText(/^src\/App\.tsx:\d+:\d+$/);

  await phone().locator("#save").click();
  await inspector().getByText("<button>").waitFor();
  const [file, line, column] = (await place.innerText()).split(":");
  try {
    await save(app, `// one\n// two\n// three\n${before}`);
    await inspector()
      .getByText(`${file}:${Number(line) + 3}:${column}`)
      .waitFor();
    await inspector().getByText("<button>").waitFor();
    await save(app, before);
    await inspector().getByText(`${file}:${line}:${column}`).waitFor();

    const button = /<button[^]*?<\/button>/.exec(
      before
        .split("\n")
        .slice(Number(line) - 1)
        .join("\n"),
    )!;
    await save(app, before.replace(button[0], ""));
    await inspector().getByText("The selected element is no longer in its file.").waitFor();
  } finally {
    await save(app, before);
  }
  await framesShow("#save", "paddingTop", "8px");
}, 60_000);

test("a click in a frame selects the element and does not reach the page", async () => {
  await phone().locator("#save").click();
  await inspector().getByText("<button>").waitFor();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  expect(await page.locator("[data-selection]").textContent()).toStartWith("button ");
  expect(await phone().locator("#save").textContent()).toBe("Saved 0");
}, 60_000);

// A card's link often stretches an `::after` over the whole card.
test("a click through an element's stretched ::after selects what is seen there", async () => {
  const stretched = await phone()
    .locator("head")
    .evaluateHandle((head) => {
      const style = document.createElement("style");
      style.textContent = `#save::after { content: ""; position: fixed; inset: 0; z-index: 1 }`;
      head.append(style);
      return style;
    });

  await phone().locator("#plain").click({ force: true });
  await inspector().getByText("src/App.tsx:18:7").waitFor();

  await phone().locator("#save").click({ force: true });
  await inspector().getByText("src/App.tsx:11:7").waitFor();

  await stretched.evaluate((style) => style.remove());
}, 60_000);

// A page whose source the plugin does not stamp still lists its elements and
// selects one to read, and offers no edit.
test("an unstamped page lists its elements, and a click selects one read-only", async () => {
  try {
    await phone()
      .locator("#save")
      .evaluate(() => {
        for (const node of document.querySelectorAll("[data-lz]")) node.removeAttribute("data-lz");
      });
    await page.locator("[data-layers] [role=treeitem]", { hasText: "button" }).first().waitFor();

    await phone().locator("#save").click();
    await page.locator("[data-page-only]").waitFor();

    expect(await page.locator("[data-page-only]").textContent()).toContain("<button>");
    expect(await inspector().getByRole("button", { name: "Delete" }).count()).toBe(0);

    // The panel reads nothing from source for an element the source lacks; the
    // read that marked it page-only answered already.
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(await page.locator("[data-notice]").count()).toBe(0);
  } finally {
    await reload();
  }
}, 60_000);

// The middle button pans from the gap between frames and from inside a frame,
// where the page owns the pointer.
test.each([
  { where: "the gap between frames", at: () => gap() },
  { where: "a frame", at: () => centreOf(page.locator("iframe").first()) },
])(
  "the middle button pans from $where",
  async ({ at }) => {
    const layer = page.locator("[data-surface] > div").first();
    const before = (await layer.boundingBox())!;
    const from = await at();

    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(from.x + 60, from.y + 40, { steps: 5 });
    await page.mouse.up({ button: "middle" });

    let moved: number[] = [];
    for (const deadline = Date.now() + 5_000; Date.now() < deadline; await Bun.sleep(50)) {
      const now = (await layer.boundingBox())!;
      moved = [Math.round(now.x - before.x), Math.round(now.y - before.y)];
      if (moved[0] === 60 && moved[1] === 40) break;
    }

    expect(moved).toEqual([60, 40]);
  },
  30_000,
);

test("a click the page scripts itself reaches the page and selects nothing", async () => {
  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();

  const heard = await phone()
    .locator("#save")
    .evaluate((save: HTMLElement) => {
      let clicks = 0;
      save.addEventListener("click", () => clicks++);
      save.click();

      return clicks;
    });
  expect(heard).toBe(1);

  await phone().locator("h1").hover();
  expect(await inspector().getByText("src/App.tsx:18:7").count()).toBe(1);
}, 60_000);

test("Shift-click removes a selected element, and Delete takes all of them", async () => {
  const before = await source();
  const shift = { modifiers: ["Shift" as const] };

  await phone().locator("#plain").click();
  await phone().locator("#brand").click(shift);
  await phone().locator("#save").click(shift);
  await alsoSelected().nth(1).waitFor();
  await phone().locator("#save").click(shift);
  await alsoSelected().nth(1).waitFor({ state: "detached" });

  await page.keyboard.press("Control+d");
  await phone().locator("#plain").nth(1).waitFor();
  await phone().locator("#brand").nth(1).waitFor();
  await alsoSelected().waitFor();

  await page.keyboard.press("Delete");
  await sourceBecomes(before);
  await page.locator("[data-selection]").waitFor({ state: "detached" });

  await page.getByRole("status").getByRole("button", { name: "Restore" }).click();
  await phone().locator("#brand").nth(1).waitFor();
  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await phone().locator("#brand").nth(1).waitFor({ state: "detached" });
}, 60_000);

test("a drag in a frame selects what it touches, Escape cancels it, and Shift adds", async () => {
  const swept = page.locator("[data-sweep]");
  const rows = () =>
    page
      .locator("[data-layers] [role=treeitem][aria-selected=true]")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-at")));
  const rowsBecome = (...lines: number[]) =>
    until(async () => Bun.deepEquals(await rows(), lines.map(elementAt)));
  const sweep = async (from: string, to: string) => {
    const first = (await phone().locator(from).boundingBox())!;
    const last = (await phone().locator(to).boundingBox())!;
    await page.mouse.move(first.x + 150, first.y + 2);
    await page.mouse.down();
    await page.mouse.move(last.x + 5, last.y + last.height - 2, { steps: 5 });
    await swept.waitFor();
  };

  await sweep("#save", "#brand");
  await page.mouse.up();
  await rowsBecome(11, 18, 19);

  await sweep("#module", "#narrow");
  await page.keyboard.press("Escape");
  await swept.waitFor({ state: "detached" });
  await page.mouse.up();
  await rowsBecome(11, 18, 19);

  await page.keyboard.down("Shift");
  await sweep("#narrow", "#narrow");
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await rowsBecome(11, 18, 19, 25);
}, 60_000);

test("the right button selects what is under it and opens a menu of actions and layers", async () => {
  const before = await source();
  const menu = page.getByRole("menu", { name: "Element" });

  await phone().locator("#brand").click({ button: "right" });
  await page.locator("[data-selection]", { hasText: /^p / }).waitFor();
  await menu.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await phone().locator("#brand").nth(1).waitFor();
  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await phone().locator("#brand").nth(1).waitFor({ state: "detached" });

  await phone().locator("#brand").click({ button: "right" });
  await menu
    .getByRole("group", { name: "Under the pointer" })
    .getByRole("menuitem", { name: /^main/ })
    .click();
  await page.locator("[data-selection]", { hasText: /^main / }).waitFor();
  await menu.waitFor({ state: "hidden" });

  await page.locator("[data-handle=place]").click({ button: "right" });
  await menu.waitFor();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  await page.locator("[data-selection]", { hasText: /^main / }).waitFor();
}, 60_000);

test("holding Alt measures from the selection to the element under the pointer", async () => {
  const distances = page.locator("[data-distance]");
  const shown = () =>
    distances.evaluateAll((lines) =>
      lines.map((line) => `${line.getAttribute("data-distance")} ${line.textContent}`).toSorted(),
    );
  const band = page.locator("[data-band=padding-top]");
  await phone().locator("#save").click();
  await band.waitFor();

  // The column's gap, and nothing across: the two overlap on that axis.
  await phone().locator("h1").hover();
  expect(await distances.count()).toBe(0);
  await page.keyboard.down("Alt");
  await distances.first().waitFor();
  expect(await shown()).toEqual(["y 8"]);

  // Inside its parent, from each edge to the same edge.
  const insets = await phone()
    .locator("#save")
    .evaluate((node) => {
      const own = node.getBoundingClientRect();
      const parent = node.parentElement!.getBoundingClientRect();
      const text = (axis: string, value: number) => `${axis} ${Math.round(value * 10) / 10}`;
      return [
        text("x", own.left - parent.left),
        text("x", parent.right - own.right),
        text("y", own.top - parent.top),
        text("y", parent.bottom - own.bottom),
      ].toSorted();
    });
  await phone()
    .locator("main")
    .hover({ position: { x: 4, y: 4 } });
  await page.waitForFunction(() => document.querySelectorAll("[data-distance]").length === 4);
  expect(await shown()).toEqual(insets);

  await page.keyboard.up("Alt");
  await band.waitFor();
  expect(await distances.count()).toBe(0);
}, 60_000);

test("the keys walk the tree from inside a page, which does not hear them", async () => {
  const heard = await phone()
    .locator("body")
    .evaluateHandle(() => {
      const keys: string[] = [];
      document.addEventListener("keydown", ({ key }) => keys.push(key));
      return keys;
    });

  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  await page.keyboard.press("Tab");
  await inspector().getByText("src/App.tsx:19:7").waitFor();
  await page.keyboard.press("Shift+Tab");
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  await page.keyboard.press("Shift+Enter");
  await inspector().getByText("<main>").waitFor();
  await page.keyboard.press("Enter");
  await inspector().getByText("<main>").waitFor({ state: "detached" });
  expect(await heard.jsonValue()).toEqual([]);

  await page.keyboard.press("Control+k");
  await page.keyboard.type("100%");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "100%" }).waitFor();
  await page.getByRole("button", { name: /^Fit to window/ }).click();

  await page.keyboard.press("Escape");
}, 60_000);

test("a duplicated element is selected, and undo after removing it selects it again", async () => {
  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  const before = await source();
  const plain = /<p id="plain">.*<\/p>/.exec(before)![0];

  await page.keyboard.press("Control+d");
  await inspector().getByText("src/App.tsx:19:7").waitFor();
  await phone().locator("#plain").nth(1).waitFor();
  expect(await source()).toBe(before.replace(plain, `${plain}\n      ${plain}`));

  await page.keyboard.press("Delete");
  await sourceBecomes(before);
  await phone().locator("#plain").nth(1).waitFor({ state: "detached" });
  expect(await inspector().getByText("src/App.tsx:19:7").count()).toBe(0);

  await page.getByRole("status").getByRole("button", { name: "Restore" }).click();
  await inspector().getByText("src/App.tsx:19:7").waitFor();
  await page.getByRole("button", { name: "Undo" }).click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  await phone().locator("#plain").nth(1).waitFor({ state: "detached" });
  expect(await source()).toBe(before);
}, 60_000);
