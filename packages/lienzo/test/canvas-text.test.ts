// Text edits: typed in the inspector, over the page on a double click, and
// into the place of the source that states the text.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  bind,
  clearSelection,
  inspector,
  openCanvas,
  phone,
  reload,
  save,
  source,
  sourceBecomes,
  start,
  tree,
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

test("text typed in the inspector lands in source", async () => {
  const before = await source();
  await phone().locator("#plain").click();
  // The page reports the click by message; the panel shows the new element
  // once it arrives.
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  const field = inspector().locator("textarea[name=text]");
  await field.fill("Guardado");
  await field.blur();
  await phone().getByText("Guardado").waitFor();
  expect(await source()).toContain(`<p id="plain">Guardado</p>`);

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
}, 60_000);

test("a double click types over a text in the page, and writes it where the source states it", async () => {
  const original = await source();
  const plain = `      <p id="plain">No classes yet</p>\n`;
  const start = original
    .replace("export function", `const items = [{ name: "One" }];\n\nexport function`)
    .replace(plain, `${plain}      <b>{items[0].name}</b>\n`);
  const undo = page.getByRole("button", { name: "Undo" });
  const field = phone().locator("lienzo-text");

  try {
    await save(path.join(root, "src/App.tsx"), start);
    await phone().locator("b", { hasText: "One" }).waitFor();

    // The letters are shortcuts of the canvas, and the space presses a button.
    await phone().locator("#save").dblclick();
    await page.keyboard.type("Add all");
    await page.keyboard.press("Enter");
    await sourceBecomes(start.replace("Saved {count}", "Add all {count}"));
    await phone().getByText("Add all 0").waitFor();
    await undo.click();
    await sourceBecomes(start);
    await phone().getByText("Saved 0").waitFor();

    await phone().locator("b").dblclick();
    await page.keyboard.type("First");
    await phone().locator("#brand").click();
    await sourceBecomes(start.replace(`"One"`, `"First"`));
    await undo.click();
    await sourceBecomes(start);
    await phone().locator("b", { hasText: "One" }).waitFor();

    await phone().locator("#plain").click();
    await inspector().getByText("src/App.tsx:20:7").waitFor();
    await page.keyboard.press("Enter");
    await field.waitFor();
    await page.keyboard.type("Dropped");
    await page.keyboard.press("Escape");
    await phone().getByText("No classes yet", { exact: true }).waitFor();
    expect(await field.count()).toBe(0);
    expect(await source()).toBe(start);
  } finally {
    await save(path.join(root, "src/App.tsx"), original);
  }
  await reload();
}, 60_000);

test("text beside an expression, and text from data, are edited in the inspector", async () => {
  const original = await source();
  const plain = `      <p id="plain">No classes yet</p>\n`;
  const start = original
    .replace(
      "export function",
      `const items = [{ name: "One" }, { name: "Two" }];\n\nexport function`,
    )
    .replace(
      plain,
      `${plain}      {items.map((item) => (\n        <b key={item.name}>{item.name}</b>\n      ))}\n`,
    );
  const undo = page.getByRole("button", { name: "Undo" });
  const pieces = inspector().locator("textarea[name=piece]");
  const change = async (text: string) => {
    await pieces.fill(text);
    await pieces.press("Tab");
  };

  try {
    await save(path.join(root, "src/App.tsx"), start);
    await phone().locator("b").nth(1).click();
    await inspector().getByText("Written in src/App.tsx:").waitFor();
    expect(await pieces.inputValue()).toBe("Two");
    await change("Second");
    await sourceBecomes(start.replace(`"Two"`, `"Second"`));
    await phone().getByText("Second", { exact: true }).waitFor();
    await undo.click();
    await sourceBecomes(start);
    await phone().getByText("Two", { exact: true }).waitFor();

    const twice = start.replace("const items", `const other = [{ name: "Two" }]; const items`);
    const place = inspector().locator("select[name=place]");
    await save(path.join(root, "src/App.tsx"), twice);
    await phone().locator("b").nth(1).click();
    await place.waitFor();
    expect(await place.locator("option:checked").textContent()).toStartWith("items › name");
    await place.selectOption({ index: 1 });
    await change("Second");
    await sourceBecomes(twice.replace(`"Two"`, `"Second"`));
    await undo.click();
    await sourceBecomes(twice);
    await save(path.join(root, "src/App.tsx"), start);

    await phone().locator("#save").click();
    await page.waitForFunction(
      () => document.querySelector<HTMLTextAreaElement>("textarea[name=piece]")?.value === "Saved",
    );
    await change("Stored");
    await sourceBecomes(start.replace("Saved {count}", "Stored {count}"));
    await undo.click();
    await sourceBecomes(start);
  } finally {
    await save(path.join(root, "src/App.tsx"), original);
  }
  await reload();
}, 60_000);
