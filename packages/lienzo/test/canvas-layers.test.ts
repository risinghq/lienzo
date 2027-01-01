// The Layers panel: its rows pick and select, search and the keys walk the
// same tree the canvas shows, and a row's eye hides its element in the page.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  bind,
  clearSelection,
  elementAt,
  inspector,
  layerAt,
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

test("a layer row selects the parent of the element picked in the frame", async () => {
  await page.getByRole("tab", { name: "Layers" }).click();
  await phone().locator("#save").click();

  const layers = page.locator("[data-layers]");
  await layers.locator("[aria-selected=true]").and(layerAt(11)).waitFor();

  await layers.getByRole("treeitem").filter({ hasText: "main" }).click();
  await inspector().getByText("src/App.tsx:9:5").waitFor();
  await page.waitForFunction(() =>
    document.querySelector("[data-selection]")?.textContent?.startsWith("main "),
  );

  // The page is asked about an element selected here as about one picked in it.
  await layerAt(18).click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  await inspector().getByText("main > #plain").waitFor();
}, 60_000);

test("searching and walking Layers selects the same elements on the canvas", async () => {
  const before = await source();
  await page.getByRole("tab", { name: "Layers" }).click();
  const tree = page.getByRole("tree", { name: "Layers" });
  const search = page.getByRole("searchbox", { name: "Search layers" });
  const active = async () => {
    const id = await tree.getAttribute("aria-activedescendant");
    return page.locator(`[id="${id}"]`);
  };
  const chosen = () => tree.locator('[aria-selected="true"]');
  const canvasShows = async (tag: string, line: number) => {
    await inspector().getByText(`src/App.tsx:${line}:7`).waitFor();
    await page.waitForFunction(
      (tag) => document.querySelector("[data-selection]")?.textContent?.startsWith(`${tag} `),
      tag,
    );
  };

  try {
    await layerAt(9).click();
    await layerAt(9).getByRole("button", { name: "Collapse" }).click();
    expect(await layerAt(9).getAttribute("aria-expanded")).toBe("false");
    await phone().locator("body").focus();
    await page.keyboard.press("Control+f");
    expect(await search.evaluate((field) => field === document.activeElement)).toBe(true);

    await search.fill("NO CLASSES YET");
    await page.getByRole("status").getByText("1 match", { exact: true }).waitFor();
    expect(await tree.getByRole("treeitem").count()).toBe(2);
    await search.press("ArrowDown");
    expect(await (await active()).getAttribute("data-at")).toBe(elementAt(9));
    await page.keyboard.press("ArrowRight");
    expect(await (await active()).getAttribute("aria-selected")).toBe("true");
    await canvasShows("p", 18);

    await page.keyboard.press("Shift+ArrowUp");
    expect(await chosen().count()).toBe(2);
    await page.keyboard.press("Shift+ArrowDown");
    expect(await chosen().count()).toBe(2);
    await canvasShows("p", 18);

    await layerAt(9).click({ modifiers: ["Shift"] });
    expect(await chosen().count()).toBe(1);
    expect(await layerAt(9).getAttribute("aria-selected")).toBe("false");
    expect(await layerAt(18).getAttribute("aria-selected")).toBe("true");
    await canvasShows("p", 18);

    await search.focus();
    await search.press("Enter");
    expect(await (await active()).getAttribute("data-at")).toBe(elementAt(18));
    await search.focus();
    await search.press("Escape");
    expect(await search.inputValue()).toBe("");
    expect(await layerAt(9).getAttribute("aria-expanded")).toBe("false");
    expect(await layerAt(18).count()).toBe(0);
    await search.press("Tab");
    expect(await layerAt(9).getAttribute("aria-selected")).toBe("true");
    await search.focus();
    await search.press("Escape");
    expect(await (await active()).getAttribute("data-at")).toBe(elementAt(9));
    await page.keyboard.press("ArrowRight");
    expect(await (await active()).getAttribute("aria-expanded")).toBe("true");
    await page.keyboard.press("Enter");
    await canvasShows("h1", 10);
    await page.keyboard.press("ArrowLeft");
    expect(await (await active()).getAttribute("data-at")).toBe(elementAt(9));
    await page.keyboard.press("End");
    expect(await (await active()).textContent()).toBe("BadgespanOld");
    await page.waitForFunction(() =>
      document.querySelector("[data-selection]")?.textContent?.startsWith("span "),
    );
    await page.keyboard.press("Home");
    expect(await (await active()).getAttribute("data-at")).toBe(elementAt(9));

    for (const { query, count } of [
      { query: "BuTtOn", count: 1 },
      { query: "ApP", count: 7 },
      { query: "SRC/APP.TSX", count: 7 },
    ]) {
      await search.fill(query);
      await page
        .getByRole("status")
        .getByText(`${count} ${count === 1 ? "match" : "matches"}`, { exact: true })
        .waitFor();
      expect(await tree.getByRole("treeitem").count(), query).toBe(count === 1 ? 2 : count);
    }

    await search.fill("NO CLASSES YET");
    await search.press("Enter");
    await page.keyboard.press("Control+d");
    await phone().locator("#plain").nth(1).waitFor();
    await page.keyboard.press("Delete");
    await sourceBecomes(before);
    await phone().locator("#plain").nth(1).waitFor({ state: "detached" });

    await phone()
      .locator("#plain")
      .evaluate((node) => {
        node.textContent = `${"Words before the match. ".repeat(4)}Searchable ending`;
      });
    await search.fill("SEARCHABLE ENDING");
    await page.getByRole("status").getByText("1 match", { exact: true }).waitFor();
    await search.fill("no element has these words");
    await page.getByRole("status").getByText("No matches. Try another search.").waitFor();
    expect(await tree.count()).toBe(0);
    await search.press("Escape");
    await search.press("Escape");
    expect(await (await active()).count()).toBe(1);
    expect(await tree.evaluate((tree) => tree === document.activeElement)).toBe(true);
    expect(await page.locator('[data-layers] [tabindex="0"]').count()).toBe(1);
    await page.keyboard.press("Tab");
    expect(await tree.evaluate((tree) => tree === document.activeElement)).toBe(false);
  } finally {
    if ((await source()) !== before) await save(path.join(root, "src/App.tsx"), before);
    await search.fill("");
    await reload();
  }
}, 60_000);

test("a page of thousands of elements mounts the rows in view, and shows the selected one", async () => {
  await page.getByRole("tab", { name: "Layers" }).click();
  const rows = page.locator("[data-layers] [role=treeitem]");
  const selectedText = "Last cloned element";
  await phone()
    .locator("#plain")
    .evaluate((plain, selectedText) => {
      const list = document.createElement("div");
      list.id = "many";
      for (let count = 0; count < 2000; count++) list.append(plain.cloneNode(true));
      list.lastElementChild!.textContent = selectedText;
      document.body.append(list);
    }, selectedText);

  try {
    await phone().locator("#many > :last-child").click();
    const chosen = page
      .locator("[data-layers] [aria-selected=true]")
      .filter({ hasText: selectedText });
    await chosen.waitFor();
    const [row, tree] = [
      await chosen.boundingBox(),
      await page.locator("[data-layers]").boundingBox(),
    ];
    expect(row!.y).toBeGreaterThanOrEqual(tree!.y);
    expect(row!.y + row!.height).toBeLessThanOrEqual(tree!.y + tree!.height);
    expect(await rows.count()).toBeLessThan(200);

    await page.getByRole("tree", { name: "Layers" }).focus();
    await chosen.evaluate((row) => {
      row.parentElement!.parentElement!.scrollTop = 0;
    });
    await layerAt(10).waitFor();
    await page.waitForFunction(() => {
      const focused = document.activeElement;
      return (
        focused?.getAttribute("role") === "tree" &&
        document
          .getElementById(focused.getAttribute("aria-activedescendant")!)
          ?.getAttribute("aria-selected") === "true" &&
        focused.parentElement!.scrollTop === 0
      );
    });
    expect(await rows.count()).toBeLessThan(200);
  } finally {
    await phone()
      .locator("#many")
      .evaluate((list) => list.remove());
    await until(async () => (await layerAt(18).count()) === 1);
  }
}, 60_000);

test("the eye of a layer hides its element in the frame and leaves the source alone", async () => {
  await page.getByRole("tab", { name: "Layers" }).click();
  const before = await source();
  const row = layerAt(18);
  const visibility = () =>
    phone()
      .locator("#plain")
      .evaluate((n) => getComputedStyle(n).visibility);

  await row.getByRole("button", { name: "Hide" }).click();
  await row.getByRole("button", { name: "Show" }).waitFor();
  expect(await visibility()).toBe("hidden");
  expect(await source()).toBe(before);

  await row.getByRole("button", { name: "Show" }).click();
  await row.getByRole("button", { name: "Hide" }).waitFor();
  expect(await visibility()).toBe("visible");
}, 60_000);
