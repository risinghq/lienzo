// The inspector's fields: a value typed becomes a class, a token is picked by
// name, the colour picker writes what its keys say, and a field keeps what is
// typed in it while the files move.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  alsoSelected,
  bind,
  clearSelection,
  framesShow,
  inspector,
  openCanvas,
  openUntil,
  padding,
  phone,
  reload,
  repo,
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

test("a control writes the class to source and the frame, and undo restores both", async () => {
  await phone().locator("#save").click();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  await inspector().getByRole("button", { name: "8", exact: true }).first().click();
  await framesShow("#save", "paddingTop", "32px");
  expect(await source()).toContain(`className="rounded bg-slate-900 p-8 text-white md:p-3"`);
  await inspector().locator("[aria-pressed=true]", { hasText: "8" }).waitFor();

  await page.getByRole("button", { name: "Undo" }).click();
  await framesShow("#save", "paddingTop", "8px");
  expect(await padding()).toBe("8px");
  expect(await source()).toBe(await Bun.file(path.join(repo, "fixture/react/src/App.tsx")).text());
}, 60_000);

test("a computed class shows as not editable", async () => {
  await phone().locator("h1").click();
  await inspector().getByText("Code computes this element's classes").waitFor();
  expect(await inspector().locator("input[name=class]").count()).toBe(0);
}, 60_000);

test("a field keeps what is typed in it while the files change", async () => {
  const typesThrough = async (scope: string, typed: string, other: string, file: string) => {
    const at = path.join(root, file);
    const original = await Bun.file(at).text();
    const field = page.locator(`${scope} input[name="${typed}"]`);
    const old = await field.inputValue();
    const beside = await page.locator(`${scope} input[name="${other}"]`).inputValue();

    await field.fill("");
    await field.pressSequentially("7");
    // Both values change, so the typed field has a new one waiting too.
    await save(at, original.replace(`: ${old};`, ": 9px;").replace(`: ${beside};`, ": 8px;"));
    await page.waitForFunction(
      (selector) => document.querySelector<HTMLInputElement>(selector)?.value === "8px",
      `${scope} input[name="${other}"]`,
    );
    await page.keyboard.type("px");
    expect(await field.inputValue()).toBe("7px");

    await field.press("Escape");
    expect(await field.inputValue()).toBe("9px");
    await save(at, original);
    await page.waitForFunction(
      ([selector, value]) => document.querySelector<HTMLInputElement>(selector!)?.value === value,
      [`${scope} input[name="${typed}"]`, old],
    );
  };

  await page.getByRole("tab", { name: "Tokens" }).click();
  await typesThrough("[data-tokens]", "--spacing-gutter", "--color-brand", "src/style.css");

  await phone().locator("#module").click();
  await inspector().locator("input[name=padding]").waitFor();
  await typesThrough("[data-inspector]", "padding", "color", "src/card.module.css");
}, 60_000);

test("a token picked for a property is written by name, in a class and in a rule", async () => {
  const before = await source();
  const undo = page.getByRole("button", { name: "Undo" });
  const menu = (property: string) =>
    inspector().getByRole("menu", { name: `Tokens for ${property}`, exact: true });
  const open = async (property: string) => {
    await inspector()
      .getByRole("button", { name: `Tokens for ${property}`, exact: true })
      .first()
      .click();
    await menu(property).getByRole("menuitemradio").first().waitFor();
  };

  await phone().locator("#save").click();
  await open("padding-top");
  const field = (await inspector().locator("input[name=style-padding-top]").boundingBox())!;
  expect(field.width).toBeGreaterThan(40);
  expect(await inspector().evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBe(0);
  expect(await menu("padding-top").getByRole("menuitemradio", { name: "brand" }).count()).toBe(0);

  await page.keyboard.press("Escape");
  await menu("padding-top").waitFor({ state: "hidden" });
  expect(await inspector().locator("input[name=style-padding-top]").count()).toBe(1);

  await open("padding-top");
  await menu("padding-top").getByRole("menuitemradio", { name: "gutter" }).click();
  await sourceBecomes(before.replace("text-white md:p-3", "text-white md:p-3 py-gutter"));
  await framesShow("#save", "paddingTop", "24px");

  await open("padding-top");
  expect(
    await menu("padding-top").getByRole("menuitemradio", { checked: true }).textContent(),
  ).toContain("gutter");
  await page.keyboard.press("Escape");
  await undo.click();
  await sourceBecomes(before);
  // The elements below move as the page takes the undo.
  await framesShow("#save", "paddingTop", "8px");

  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const original = await stylesheet();
  const colorShows = (value: string) =>
    page.waitForFunction(
      (wanted) =>
        document.querySelector<HTMLInputElement>("[data-inspector] input[name=color]")?.value ===
        wanted,
      value,
    );

  await phone().locator("#module").click();
  await inspector().locator("input[name=color]").waitFor();
  const picker = page.getByRole("dialog", { name: "color picker", exact: true });
  await openUntil(inspector().getByRole("button", { name: "color picker", exact: true }), picker);
  const token = picker.getByRole("button", { name: "--color-brand", exact: true });
  await token.click();
  await colorShows("var(--color-brand)");
  await page.keyboard.press("Escape");
  expect(await stylesheet()).toBe(original.replace("#0f172a", "var(--color-brand)"));
  await framesShow("#module", "color", "rgb(15, 23, 42)");
  await undo.click();
  await colorShows("#0f172a");
  expect(await stylesheet()).toBe(original);
}, 60_000);

test("a hue key in the colour picker writes OKLCH with the old lightness", async () => {
  const file = path.join(root, "src/card.module.css");
  const stylesheet = () => Bun.file(file).text();
  const original = await stylesheet();
  const stated = original.replace("#0f172a", "oklch(62% 0.12 230 / 0.5)");

  try {
    await save(file, stated);
    await phone().locator("#module").click();
    const field = inspector().locator("input[name=style-color]");
    await until(async () => (await field.inputValue()) === "oklch(62% 0.12 230 / 0.5)");
    const button = inspector().getByRole("button", { name: "Text colour picker", exact: true });
    const picker = page.getByRole("dialog", { name: "Text colour picker", exact: true });
    await openUntil(button, picker);
    await picker.getByRole("slider", { name: "Hue", exact: true }).press("ArrowRight");
    await sourceBecomes(
      stated.replace("oklch(62% 0.12 230 / 0.5)", "oklch(0.62 0.12 231 / 0.5)"),
      stylesheet,
    );
    await page.keyboard.press("Escape");
    await until(async () => await button.evaluate((node) => node === document.activeElement));
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await sourceBecomes(stated, stylesheet);
  } finally {
    await save(file, original);
  }
}, 60_000);

test("arrow keys in the colour picker lead out of black, a step too small for hex at a time", async () => {
  const file = path.join(root, "src/card.module.css");
  const stylesheet = () => Bun.file(file).text();
  const original = await stylesheet();

  try {
    await save(file, original.replace("#0f172a", "#000000"));
    await phone().locator("#module").click();
    const field = inspector().locator("input[name=style-color]");
    await until(async () => (await field.inputValue()) === "#000000");
    const surface = page.getByRole("slider", { name: "Lightness and chroma", exact: true });
    await openUntil(
      inspector().getByRole("button", { name: "Text colour picker", exact: true }),
      page.getByRole("dialog", { name: "Text colour picker", exact: true }),
    );
    // One locator.press focuses the surface; the rest go to it as keys, so a
    // re-rendered slider is not re-waited for under load.
    await surface.press("ArrowUp");
    for (let step = 1; step < 10; step++) await page.keyboard.press("ArrowUp");
    await sourceBecomes(original.replace("#0f172a", "#030303"), stylesheet);
    await page.keyboard.press("Escape");
  } finally {
    await save(file, original);
  }
}, 60_000);

test("the colour picker shows the colour of a token that names another", async () => {
  const file = path.join(root, "src/style.css");
  const original = await Bun.file(file).text();
  const alias = "  --color-note: var(--color-brand);\n";

  try {
    await save(
      file,
      original.replace(/^ {2}--color-brand.*\n/m, (brand) => brand + alias),
    );
    await phone().locator("#module").click();
    const picker = page.getByRole("dialog", { name: "color picker", exact: true });
    await openUntil(inspector().getByRole("button", { name: "color picker", exact: true }), picker);
    const note = picker.getByRole("button", { name: "--color-note", exact: true });
    await note.waitFor();
    const shown = await note
      .locator("[aria-hidden] > *")
      .evaluate((swatch) => getComputedStyle(swatch).backgroundColor);
    expect(shown).toBe("rgb(15, 23, 42)");
    await page.keyboard.press("Escape");
  } finally {
    await save(file, original);
  }
}, 60_000);

test("a style field in the wide frame writes the theme's class from its breakpoint up", async () => {
  const before = await source();
  await page.frameLocator("iframe").nth(1).locator("#save").click();
  await inspector().getByRole("radio", { name: "From 1280 px (xl)" }).waitFor();

  const field = inspector().locator("input[name=style-padding-top]");
  expect(await field.inputValue()).toBe("12px");
  // Not 24px: the fixture's `--spacing-gutter` also names 1.5rem, and an
  // ambiguous value stays arbitrary.
  await field.fill("10*2");
  await field.blur();

  // The phone frame keeps 8px. Each frame is read once it has taken the update.
  await framesShow("#save", "paddingTop", "8px", "20px");
  await sourceBecomes(before.replace("text-white md:p-3", "text-white md:p-3 xl:py-5"));
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLInputElement>("[data-inspector] input[name=style-padding-top]")
        ?.value === "20px",
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
}, 60_000);

// The frames share one answer for an edit, and the read that follows leaves
// the field's value and the canvas's keys as the person left them.
test("one edit shows in both frames at once, and the field keeps its value and the keys", async () => {
  const file = path.join(root, "src/card.module.css");
  const stylesheet = () => Bun.file(file).text();
  const original = await stylesheet();

  await phone().locator("#module").click();
  const field = inspector().locator("input[name=style-color]");
  await field.waitFor();
  await field.fill("#ff0000");
  await field.press("Enter");

  // Both frames drew the one edit: a single read finds it in each, and the
  // write has landed before the next step.
  await framesShow("#module", "color", "rgb(255, 0, 0)", "rgb(255, 0, 0)");
  await until(async () => (await stylesheet()) !== original);

  expect(await field.inputValue()).toBe("#ff0000");
  await page.keyboard.press("Escape");
  expect(await inspector().count()).toBe(0);

  await page.getByRole("button", { name: "Undo" }).click();
  await until(async () => (await stylesheet()) === original);
}, 60_000);

test("a typed value shows in the frame before its edit is answered, and goes if it is refused", async () => {
  const before = await source();
  const runs = "**/__lienzo/api/run";
  await phone().locator("#save").click();
  const field = inspector().locator("input[name=style-padding-top]");
  const type = async (value: string) => {
    await field.fill(value);
    await field.press("Enter");
  };
  // The page reports the click by message; the field shows the wide frame's 12px
  // until then.
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLInputElement>("[data-inspector] input[name=style-padding-top]")
        ?.value === "8px",
  );

  // The first edit is answered only once the second is on its way, so the
  // second must still land last.
  const answer = Promise.withResolvers<void>();
  await page.route(runs, async (route) => {
    await answer.promise;
    await route.continue();
  });
  await type("20px");
  await framesShow("#save", "paddingTop", "20px");
  await type("28px");
  await framesShow("#save", "paddingTop", "28px");
  expect(await source()).toBe(before);

  answer.resolve();
  await sourceBecomes(before.replace("text-white md:p-3", "text-white md:p-3 py-7"));
  // The frame draws the write through hmr behind the file; a refused preview
  // ends by showing what the frame has, which is stale until the draw lands.
  // The wide frame holds no preview paint, so its 12px proves the write drew.
  await framesShow("#save", "paddingTop", "28px", "12px");
  await page.unroute(runs);
  expect(await padding()).toBe("28px");

  const refusal = Promise.withResolvers<void>();
  await page.route(runs, async (route) => {
    await refusal.promise;
    await route.fulfill({ json: { ok: false, reason: "not now" } });
  });
  await type("40px");
  await framesShow("#save", "paddingTop", "40px", "12px");
  refusal.resolve();
  await framesShow("#save", "paddingTop", "28px", "12px");
  // The field keeps the refused value until it lets go; leaving it first would
  // commit it again to a server no longer routed to refuse.
  await until(async () => (await field.inputValue()) === "28px");
  await page.unroute(runs);

  const undo = page.getByRole("button", { name: "Undo" });
  await undo.click();
  await sourceBecomes(before.replace("text-white md:p-3", "text-white md:p-3 py-5"));
  await undo.click();
  await sourceBecomes(before);
  await framesShow("#save", "paddingTop", "8px");
}, 60_000);

test("a style reaches a class and a stylesheet rule together, or neither", async () => {
  const before = await source();
  const sheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const sheetBefore = await sheet();
  const shift = { modifiers: ["Shift" as const] };

  await phone().locator("#module").click();
  await phone().locator("#brand").click(shift);
  await inspector().getByText("src/App.tsx:19:7").waitFor();

  const field = inspector().locator("input[name=style-margin-top]");
  await field.fill("20px");
  await field.blur();
  await framesShow("#brand", "marginTop", "20px");
  await framesShow("#module", "marginTop", "20px");
  await sourceBecomes(before.replace(`"text-brand"`, `"text-brand mt-5"`));

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await framesShow("#module", "marginTop", "0px");
  expect(await sheet()).toBe(sheetBefore);

  // The heading's class is a value in code, which no edit writes.
  await phone().locator("h1").click();
  await phone().locator("#brand").click(shift);
  await inspector().getByText("src/App.tsx:19:7").waitFor();
  await field.fill("20px");
  await field.blur();
  await page.locator("[data-notice]").waitFor();
  expect(await source()).toBe(before);

  await reload();
}, 60_000);

test("a field completes an amount, steps it, refuses nonsense, and removes it when emptied", async () => {
  const before = await source();
  const withMargin = (name: string) => before.replace(`"text-brand"`, `"text-brand ${name}"`);
  const field = inspector().locator("input[name=style-margin-top]");

  await phone().locator("#brand").click();
  await inspector().getByText("src/App.tsx:19:7").waitFor();
  await field.fill("20");
  await field.press("Enter");
  await sourceBecomes(withMargin("mt-5"));

  await field.focus();
  await field.press("Shift+ArrowUp");
  await field.press("ArrowDown");
  await field.press("ArrowDown");
  await framesShow("#brand", "marginTop", "28px");
  expect(await source()).toBe(withMargin("mt-5"));
  await field.press("Enter");
  await sourceBecomes(withMargin("mt-7"));

  await field.fill("wide");
  await field.press("Enter");
  expect(await field.evaluate((node: HTMLInputElement) => node.validationMessage)).toContain(
    "wide",
  );
  await field.press("Escape");
  await framesShow("#brand", "marginTop", "28px");
  expect(await source()).toBe(withMargin("mt-7"));

  await field.fill("");
  await field.press("Enter");
  await sourceBecomes(before);

  await reload();
}, 60_000);

test("a class is added to and removed from every selected element, one undo step each", async () => {
  const before = await source();
  const withClass = before
    .replace("md:p-3", "md:p-3 italic")
    .replace(`"text-brand"`, `"text-brand italic"`);

  await phone().locator("#brand").click();
  await phone()
    .locator("#save")
    .click({ modifiers: ["Shift"] });
  await alsoSelected().waitFor();

  await inspector().locator("input[name=class]").fill("italic");
  await inspector().locator("input[name=class]").press("Enter");
  await sourceBecomes(withClass);

  // Only what both have is listed.
  await inspector().getByRole("button", { name: "Remove italic" }).waitFor();
  expect(await inspector().getByRole("button", { name: "Remove text-brand" }).count()).toBe(0);

  await inspector().getByRole("button", { name: "Remove italic" }).click();
  await sourceBecomes(before);
  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(withClass);
  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);

  await reload();
}, 60_000);
