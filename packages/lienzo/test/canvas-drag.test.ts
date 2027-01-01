// What a drag does: a handle writes on release, a drop reparents or copies,
// and every selected element moves as one undo step.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  alsoSelected,
  bind,
  centreOf,
  clearSelection,
  dragDown,
  framesShow,
  hold,
  inspector,
  layerAt,
  openCanvas,
  padding,
  phone,
  reload,
  save,
  scaleOf,
  source,
  sourceBecomes,
  start,
  tree,
  until,
  zoomInOn,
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

test("a dragged padding handle shows in the frame at once and writes source on release", async () => {
  const before = await source();
  await phone().locator("#save").click();
  const handle = page.locator("[data-handle=padding-top]");

  await zoomInOn(phone().locator("#save"), 4);
  await page.getByText("400%").waitFor();
  await handle.waitFor();

  // The margin handles lie outside the button, over the element around it.
  await page.locator("[data-handle=margin-top]").click();
  await page.locator("[data-selection]", { hasNotText: /^button/ }).waitFor();
  await phone().locator("#save").click();
  await page.locator("[data-selection]", { hasText: /^button/ }).waitFor();
  await phone().locator("#save").click();
  await handle.waitFor();

  const paddingBecomes = async (expected: string) => {
    for (const deadline = Date.now() + 10_000; Date.now() < deadline; await Bun.sleep(20)) {
      if ((await padding()) === expected) return;
    }
    expect(await padding()).toBe(expected);
  };

  await dragDown(handle, 8);
  await paddingBecomes("16px");
  expect(await source()).toBe(before);

  await page.keyboard.press("Escape");
  await paddingBecomes("8px");
  await page.mouse.up();
  expect(await source()).toBe(before);

  await dragDown(handle, 8);
  await paddingBecomes("16px");
  await page.mouse.up();
  await sourceBecomes(before.replace("p-2 text-white md:p-3", "p-2 text-white md:p-3 py-4"));
  await inspector().locator("input[name=style-padding-top]").waitFor();
  expect(await padding()).toBe("16px");

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await paddingBecomes("8px");
  await reload();
}, 60_000);

test("a drag shows on every selected element and writes them as one undo step", async () => {
  const before = await source();
  await phone().locator("#brand").click();
  await phone()
    .locator("#save")
    .click({ modifiers: ["Shift"] });
  await page.locator("[data-selection]", { hasText: /^button/ }).waitFor();
  await alsoSelected().waitFor();

  await zoomInOn(phone().locator("#save"), 4);
  await dragDown(page.locator("[data-handle=padding-top]"), 8);
  await framesShow("#save", "paddingTop", "16px");
  await framesShow("#brand", "paddingTop", "16px");
  expect(await source()).toBe(before);

  await page.mouse.up();
  await sourceBecomes(
    before.replace("md:p-3", "md:p-3 py-4").replace(`"text-brand"`, `"text-brand py-4"`),
  );
  await alsoSelected().waitFor();

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await framesShow("#brand", "paddingTop", "0px");
  await alsoSelected().waitFor();

  await reload();
}, 60_000);

test("the gap of a flex container drags as one value and writes source on release", async () => {
  const before = await source();
  await phone()
    .locator("main")
    .click({ position: { x: 4, y: 4 } });
  await page.locator("[data-selection]", { hasText: /^main/ }).waitFor();
  const handle = page.locator("[data-handle=row-gap]");
  await handle.waitFor();

  const items = await phone().locator("main > *").count();
  expect(await page.locator("[data-band=row-gap]").count()).toBe(items - 1);
  expect(await page.locator("[data-handle=column-gap]").count()).toBe(0);

  await dragDown(handle, 8);
  await framesShow("main", "rowGap", "16px");
  expect(await source()).toBe(before);
  await page.mouse.up();
  await sourceBecomes(before.replace("gap-2 p-6", "gap-2 p-6 gap-y-4"));

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await framesShow("main", "rowGap", "8px");
}, 60_000);

test("the bottom edge drags the height and writes source on release", async () => {
  const before = await source();
  const main = phone().locator("main");
  await main.click({ position: { x: 4, y: 4 } });
  await page.locator("[data-selection]", { hasText: /^main/ }).waitFor();
  await page.locator("[data-handle=width]").waitFor();

  const heightOf = () => main.evaluate((node) => Number.parseFloat(getComputedStyle(node).height));
  const natural = await heightOf();
  const wanted = Math.round((natural + 40) / 4) * 4;

  await dragDown(page.locator("[data-handle=height]"), 40);
  await framesShow("main", "height", `${wanted}px`);
  expect(await source()).toBe(before);
  await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector("[data-handle=height] span"));
  expect(await source()).toMatch(/gap-2 p-6 h-\S+"/);
  expect(await heightOf()).toBe(wanted);

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await framesShow("main", "height", `${natural}px`);
}, 60_000);

test("a drag snaps to an alignment and shows its line, and Ctrl drags freely", async () => {
  const before = await source();
  const save = phone().locator("#save");
  await save.click();
  // Size handles need a box of 56 px, and the drag has to end inside the canvas.
  await zoomInOn(save, 2.25);
  const handle = page.locator("[data-handle=width]");
  await handle.waitFor();

  // As wide as the content of its parent, and a width just short of it.
  const full = await phone()
    .locator("main")
    .evaluate(
      (node) => node.clientWidth - 2 * Number.parseFloat(getComputedStyle(node).paddingLeft),
    );
  const near = full - 2;
  const natural = await save.evaluate((node) => Number.parseFloat(getComputedStyle(node).width));
  const scale = await scaleOf();
  const guides = page.locator("[data-guide]");

  const from = await hold(handle);
  const to = from.x + (near - natural) * scale;
  await page.keyboard.down("Control");
  await page.mouse.move(to, from.y, { steps: 5 });
  await framesShow("#save", "width", `${near}px`);
  expect(await guides.count()).toBe(0);

  await page.keyboard.up("Control");
  await page.mouse.move(to + 0.2, from.y);
  await framesShow("#save", "width", `${full}px`);
  await guides.first().waitFor();
  expect(await source()).toBe(before);

  await page.mouse.up();
  await guides.first().waitFor({ state: "detached" });
  await page.waitForFunction(() => !document.querySelector("[data-handle=width] span"));
  expect(await source()).toMatch(/id="save"[^>]* w-\S+"/);

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);
  await framesShow("#save", "width", `${natural}px`);
  await reload();
}, 60_000);

test("an absolutely positioned element is moved by its label, on both axes at once", async () => {
  const original = await source();
  const placing = async (classes: string) => {
    const placed = original.replace(
      'id="brand" className="text-brand"',
      `id="brand" className="${classes}"`,
    );
    await save(path.join(root, "src/App.tsx"), placed);
    return placed;
  };
  const grip = page.locator("[data-handle=position]");
  const dragBy = async (x: number, y: number, held = grip) => {
    const scale = await scaleOf();
    const from = await hold(held);
    await page.keyboard.down("Control");
    await page.mouse.move(from.x + x * scale, from.y + y * scale, { steps: 5 });
    await page.keyboard.up("Control");
  };
  const undo = page.getByRole("button", { name: "Undo" });

  try {
    await phone().locator("#plain").click();
    await page.locator("[data-selection]").waitFor();
    expect(await grip.count()).toBe(0);

    const left = await placing("absolute top-40 left-10 text-brand");
    await framesShow("#brand", "top", "160px");
    await phone().locator("#brand").click();
    await dragBy(40, 60);
    await framesShow("#brand", "left", "80px");
    await framesShow("#brand", "top", "220px");
    expect(await source()).toBe(left);

    await page.keyboard.press("Escape");
    await framesShow("#brand", "left", "40px");
    await page.mouse.up();
    expect(await source()).toBe(left);

    await dragBy(40, 60);
    await page.mouse.up();
    await sourceBecomes(left.replace("top-40 left-10", "top-55 left-20"));
    await framesShow("#brand", "left", "80px");
    await undo.click();
    await sourceBecomes(left);

    const right = await placing("absolute top-40 right-10 text-brand");
    await framesShow("#brand", "right", "40px");
    await phone().locator("#brand").click();
    await dragBy(-40, 0);
    await page.mouse.up();
    await sourceBecomes(right.replace("right-10", "right-20"));
    await undo.click();
    await sourceBecomes(right);

    // The element itself is as good a grip as its label, once it is selected.
    await framesShow("#brand", "right", "40px");
    await dragBy(-40, 0, phone().locator("#brand"));
    await page.mouse.up();
    await sourceBecomes(right.replace("right-10", "right-20"));
    await undo.click();
    await sourceBecomes(right);
  } finally {
    await save(path.join(root, "src/App.tsx"), original);
  }
  await reload();
}, 60_000);

test("an element is dragged into another parent, in the page, by its label and in Layers", async () => {
  const original = await source();
  const brand = `      <p id="brand" className="text-brand">\n        Brand\n      </p>\n`;
  const box = (inside: string) =>
    `      <section id="box" className="flex w-60 gap-4 p-6">${inside}</section>\n`;
  const start = original.replace(brand, brand + box(`<b id="cell">One</b>`));
  const plain = `      <p id="plain">No classes yet</p>\n`;
  const place = page.locator("[data-handle=place]");
  const undo = page.getByRole("button", { name: "Undo" });
  const flat = (code: string) => code.replace(/\s+/g, "");
  const movedTo = (after: string) =>
    flat(start.replace(plain, "")).replace(flat(after), flat(after) + flat(plain));
  const flatSource = async () => flat(await source());

  const drag = async (grip = place) => {
    await phone().locator("#plain").click();
    await page.locator("[data-selection]", { hasText: /^p / }).waitFor();
    await grip.hover();
    await page.mouse.down();
    const to = await centreOf(phone().locator("#cell"));
    await page.mouse.move(to.x + 10, to.y, { steps: 5 });
    await page.locator("[data-landing]").waitFor();
  };

  try {
    await save(path.join(root, "src/App.tsx"), start);
    await phone().locator("#cell").waitFor();

    await drag();
    await page.keyboard.press("Escape");
    await page.locator("[data-landing]").waitFor({ state: "detached" });
    await page.mouse.up();
    expect(await source()).toBe(start);

    await drag();
    await page.mouse.up();
    await sourceBecomes(movedTo(`<b id="cell">One</b>`), flatSource);
    await phone().locator("#box > #plain").waitFor();
    await page.locator("[data-selection]", { hasText: /^p / }).waitFor();
    await undo.click();
    await sourceBecomes(start);

    await phone().locator("main > #plain").waitFor();
    await drag(phone().locator("#plain"));
    await page.mouse.up();
    await sourceBecomes(movedTo(`<b id="cell">One</b>`), flatSource);
    await undo.click();
    await sourceBecomes(start);

    const row = (tag: string, line: number) => layerAt(line).filter({ hasText: tag });
    const lineOf = (snippet: string) => start.slice(0, start.indexOf(snippet)).split("\n").length;
    await phone().locator("main > #plain").click();
    const from = row("p", lineOf(`<p id="plain"`));
    const onto = row("section", lineOf(`<section`));
    await from.and(page.locator("[aria-selected=true]")).hover();
    await page.mouse.down();
    const middle = await centreOf(onto);
    // The browser tells a row of the drag only when the pointer moves.
    for (let x = 0; !(await onto.getAttribute("style"))?.includes("box-shadow"); x = 1 - x) {
      await page.mouse.move(middle.x + x, middle.y);
      await Bun.sleep(50);
    }
    await page.mouse.up();
    await sourceBecomes(movedTo(`<b id="cell">One</b>`), flatSource);
    await undo.click();
    await sourceBecomes(start);
  } finally {
    await save(path.join(root, "src/App.tsx"), original);
  }
  await reload();
}, 60_000);

test("a row takes copies, several elements at once, a wrapper and other sizes, each one undo step", async () => {
  const original = await source();
  const [uno, dos, tres, free] = [
    `<b id="uno" className="w-20">Uno</b>`,
    `<b id="dos">Dos</b>`,
    `<b id="tres">Tres</b>`,
    `<i id="free" className="absolute left-2 top-2">Free</i>`,
  ] as const;
  const withRow = (...inside: string[]) => {
    const row = `<section id="row" className="relative flex h-40 w-80 items-start gap-4 p-6">${inside.join("")}</section>`;
    return original.replace(`<p id="plain">`, `${row}<p id="plain">`);
  };
  const start = withRow(uno, dos, tres, free);

  const select = async (first: string, ...others: string[]) => {
    await clearSelection();
    await phone().locator(first).click();
    for (const other of others) {
      await phone()
        .locator(other)
        .click({ modifiers: ["Shift"] });
    }
    await until(async () => (await alsoSelected().count()) === others.length);
    await page.locator("[data-selection]").waitFor();
  };
  const dragTo = async (from: string, to: { x: number; y: number }) => {
    const { x, y } = await centreOf(phone().locator(from));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
  };
  const pastTres = async () => {
    const { x, y } = await centreOf(phone().locator("#tres"));
    return { x: x + 8, y };
  };
  const sizeFrom = (size: string, way: string) =>
    inspector().getByRole("group", { name: size }).getByRole("button", { name: way });
  const landing = page.locator("[data-landing]");
  // Where a drag drops an element depends on the zoom.
  const placedSource = async () => (await source()).replace(/left-\S+ top-(?!2")[^"]+/, "PLACED");
  // The row as the page has it, whatever marks the elements carry.
  const drawn = () =>
    phone()
      .locator("#row")
      .evaluate((row) =>
        [...row.querySelectorAll("*")].map((one) => one.id + one.className).join(),
      );

  const moves: Record<string, { act: () => Promise<void>; row: string[] }> = {
    "several move together": {
      act: async () => {
        await select("#uno", "#dos");
        await dragTo("#uno", await pastTres());
        await landing.waitFor();
        await page.mouse.up();
      },
      row: [tres, uno, dos, free],
    },
    "Alt leaves the element and moves a copy": {
      act: async () => {
        await select("#uno");
        await page.keyboard.down("Alt");
        await dragTo("#uno", await pastTres());
        await landing.waitFor();
        await page.mouse.up();
        await page.keyboard.up("Alt");
      },
      row: [uno, dos, tres, uno, free],
    },
    "Alt copies an element its insets place": {
      act: async () => {
        await select("#free");
        await page.keyboard.down("Alt");
        const { x, y } = await centreOf(phone().locator("#free"));
        await dragTo("#free", { x, y: y + 200 });
        await page.locator("[data-selection]", { hasText: /top (?!8 )/ }).waitFor();
        await page.mouse.up();
        await page.keyboard.up("Alt");
      },
      row: [uno, dos, tres, free, free.replace("left-2 top-2", "PLACED")],
    },
    "Shift A wraps them in a layout that looks the same": {
      act: async () => {
        await select("#uno", "#dos");
        await page.keyboard.press("Shift+A");
        await inspector()
          .getByRole("button", { name: "Align to the top", pressed: true })
          .waitFor();
      },
      row: [`<div className="flex items-start gap-4">${uno}${dos}</div>`, tres, free],
    },
    "a width that hugs is not written": {
      act: async () => {
        await select("#uno");
        await sizeFrom("Width from", "Hug contents").click();
      },
      row: [`<b id="uno">Uno</b>`, dos, tres, free],
    },
    "several fill their container": {
      act: async () => {
        await select("#uno", "#dos");
        await sizeFrom("Width from", "Fill container").click();
      },
      row: [
        `<b id="uno" className="flex-1">Uno</b>`,
        `<b className="flex-1" id="dos">Dos</b>`,
        tres,
        free,
      ],
    },
  };

  try {
    await save(path.join(root, "src/App.tsx"), start);
    await phone().locator("#tres").waitFor();
    const asDrawn = await drawn();

    for (const [name, { act, row }] of Object.entries(moves)) {
      await act();
      await sourceBecomes(withRow(...row), placedSource).catch((error) => {
        throw new Error(name, { cause: error });
      });

      await clearSelection();
      await page.getByRole("button", { name: "Undo" }).click();
      await sourceBecomes(start);
      await until(async () => (await drawn()) === asDrawn);
    }
  } finally {
    await save(path.join(root, "src/App.tsx"), original);
  }
  await reload();
}, 60_000);
