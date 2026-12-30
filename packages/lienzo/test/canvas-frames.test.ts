import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import { openCanvas, save, until, type Canvas } from "./canvas.ts";

type Frame = {
  id: string;
  path: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
  shows?: { variation: string; version: string };
  of?: string;
};
let canvas: Canvas;
let page: Page;
const starting: Frame[] = [
  { id: "a", path: "/", width: 180, height: 360, x: 0, y: 0 },
  { id: "b", path: "/", width: 180, height: 360, x: 320, y: 0 },
  { id: "c", path: "/", width: 180, height: 360, x: 640, y: 0 },
];

beforeAll(async () => {
  canvas = await openCanvas("react");
  page = canvas.page;
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

async function seed(frames: Frame[] = starting) {
  await page.evaluate((frames) => {
    localStorage.setItem("lienzo.frames", JSON.stringify(frames));
    localStorage.removeItem("lienzo.canvas");
    localStorage.removeItem("lienzo.guides");
    localStorage.removeItem("lienzo.rulers");
    sessionStorage.removeItem("lienzo.canvas");
  }, frames);
  await canvas.reload();
  await page.keyboard.press("Control+\\");
  await page.keyboard.press("Shift+1");
}

beforeEach(() => seed(), 30_000);

const frame = (id: string) => page.locator(`[data-frame="${id}"]`);
const name = (id: string) => frame(id).locator("[data-frame-name]");
const saved = () =>
  page.evaluate(() => JSON.parse(localStorage.getItem("lienzo.frames")!) as Frame[]);
const positions = () =>
  page.locator("[data-frame]").evaluateAll((frames) =>
    Object.fromEntries(
      frames.map((node) => {
        const frame = node as HTMLElement;
        return [
          frame.dataset.frame!,
          { x: parseFloat(frame.style.left), y: parseFloat(frame.style.top) },
        ];
      }),
    ),
  );

async function at(expected: Record<string, { x: number; y: number }>) {
  await until(async () => {
    const actual = await positions();
    return Object.entries(expected).every(([id, place]) => Bun.deepEquals(actual[id], place));
  });
  expect(await positions()).toMatchObject(expected);
}

async function startDrag(id: string, dx: number, dy: number, modifiers: string[] = []) {
  const head = (await name(id).boundingBox())!;
  const iframe = frame(id).locator("iframe");
  const scale =
    (await iframe.boundingBox())!.width / (await iframe.evaluate((node) => node.offsetWidth));
  await page.mouse.move(head.x + Math.min(10, head.width / 2), head.y + head.height / 2);
  await page.mouse.down();
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.move(
    head.x + Math.min(10, head.width / 2) + dx * scale,
    head.y + head.height / 2 + dy * scale,
    { steps: 4 },
  );
}

async function drop(modifiers: string[] = []) {
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
}

async function command(words: string) {
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Find a command, a page or a layer").fill(words);
  await page.keyboard.press("Enter");
}

test("saved frames without places keep the row, and a pointer move survives reload", async () => {
  await seed(starting.map(({ x: _x, y: _y, ...frame }) => frame));
  await at({ a: { x: 0, y: 0 }, b: { x: 260, y: 0 }, c: { x: 520, y: 0 } });
  await startDrag("a", -63, 137, ["Control"]);
  await drop(["Control"]);
  await at({ a: { x: -63, y: 137 } });
  expect((await saved()).find(({ id }) => id === "a")).toMatchObject({ x: -63, y: 137 });
  await canvas.reload();
  await at({ a: { x: -63, y: 137 }, b: { x: 260, y: 0 } });
}, 30_000);

test("dragging snaps edges, centres and equal gaps, with guides, axis lock and cancellation", async () => {
  const cases = [
    { name: "edge", dx: 317, dy: 420, expected: { x: 320, y: 420 } },
    { name: "centre", dx: 348, dy: 420, expected: { x: 350, y: 420 }, width: 240 },
    { name: "equal gap", dx: 957, dy: 0, expected: { x: 960, y: 0 } },
  ];
  for (const scenario of cases) {
    await seed(
      starting.map((frame) =>
        frame.id === "b" && scenario.width ? { ...frame, width: scenario.width } : frame,
      ),
    );
    await startDrag("a", scenario.dx, scenario.dy);
    expect(await page.locator("[data-frame-guide]").count(), scenario.name).toBeGreaterThan(0);
    await drop();
    expect((await positions()).a, scenario.name).toEqual(scenario.expected);
  }

  await seed();
  await startDrag("a", 317, 103, ["Control"]);
  expect(await page.locator("[data-frame-guide]").count()).toBe(0);
  await drop(["Control"]);
  await at({ a: { x: 317, y: 103 } });
  await startDrag("a", 51, 11, ["Control", "Shift"]);
  await at({ a: { x: 368, y: 103 } });
  await page.keyboard.press("Escape");
  await drop(["Control", "Shift"]);
  await at({ a: { x: 317, y: 103 } });
}, 60_000);

test("several selected frames move and undo as one step without reloading their pages", async () => {
  await page.locator("iframe").evaluateAll((frames) =>
    frames.forEach((frame) => {
      frame.contentDocument!.documentElement.dataset.frameLifetime = "kept";
    }),
  );
  await name("a").click();
  await name("b").click({ modifiers: ["Shift"] });
  expect(await page.locator("[data-frame-selected]").count()).toBe(2);
  await startDrag("a", 37, 82, ["Control"]);
  await drop(["Control"]);
  await at({ a: { x: 37, y: 82 }, b: { x: 357, y: 82 } });
  await page.keyboard.press("Control+z");
  await at({ a: { x: 0, y: 0 }, b: { x: 320, y: 0 } });
  await page.keyboard.press("Control+Shift+z");
  await at({ a: { x: 37, y: 82 }, b: { x: 357, y: 82 } });
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await at({ a: { x: 38, y: 92 }, b: { x: 358, y: 92 } });
  expect(
    await page
      .locator("iframe")
      .evaluateAll((frames) =>
        frames.map((frame) => frame.contentDocument!.documentElement.dataset.frameLifetime),
      ),
  ).toEqual(["kept", "kept", "kept"]);
  await page.keyboard.press("Enter");
  await page.locator("[data-selection]").waitFor();
  expect(await page.locator("[data-frame-selected]").count()).toBe(0);
}, 30_000);

test("marquee selects frames and Shift toggles them while element selection stays exclusive", async () => {
  const boxes = await page.locator("[data-frame] iframe").evaluateAll((frames) =>
    frames.map((frame) => {
      const { x, y, width, height } = frame.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
  const [a, b] = boxes;
  await page.mouse.move(a!.x - 20, a!.y - 40);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width + 20, b!.y + b!.height + 20);
  await page.mouse.up();
  expect(await page.locator("[data-frame-selected]").count()).toBe(2);
  await name("b").click({ modifiers: ["Shift"] });
  expect(await page.locator("[data-frame-selected]").count()).toBe(1);
  await page.frameLocator('[data-frame="a"] iframe').locator("#save").click();
  await page.locator("[data-selection]").waitFor();
  expect(await page.locator("[data-frame-selected]").count()).toBe(0);
  await name("c").click();
  await page.locator("[data-selection]").waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  expect(await page.locator("[data-frame-selected]").count()).toBe(0);
}, 30_000);

test("frame steps and code edits undo in order and frame undo leaves external edits intact", async () => {
  const file = path.join(canvas.root, "src/App.tsx");
  const before = await Bun.file(file).text();
  try {
    await name("a").click();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Control+\\");
    await page.frameLocator('[data-frame="a"] iframe').locator("#save").click();
    const field = page.locator('[data-inspector] input[name="class"]');
    await field.fill(`${await field.inputValue()} p-8`);
    await field.press("Enter");
    await until(async () => (await Bun.file(file).text()) !== before);
    const edited = await Bun.file(file).text();
    await name("a").click();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Control+z");
    await at({ a: { x: 1, y: 0 } });
    expect(await Bun.file(file).text()).toBe(edited);
    await page.keyboard.press("Control+z");
    await until(async () => (await Bun.file(file).text()) === before);
    await at({ a: { x: 1, y: 0 } });
    await page.keyboard.press("Control+z");
    await at({ a: { x: 0, y: 0 } });
    await page.keyboard.press("Control+Shift+z");
    await at({ a: { x: 1, y: 0 } });
    await save(file, `${before}\n`);
    await page.keyboard.press("Control+z");
    await at({ a: { x: 0, y: 0 } });
    expect(await Bun.file(file).text()).toBe(`${before}\n`);
  } finally {
    await save(file, before);
  }
}, 30_000);

test("duplicates find a free place, and resize and removal each undo without losing another page", async () => {
  await name("a").click();
  await page.keyboard.press("Control+d");
  await until(async () => (await page.locator("[data-frame]").count()) === 4);
  const copy = (await saved()).find(({ id }) => !starting.some((frame) => frame.id === id))!;
  expect(copy).toMatchObject({ x: 900, y: 0, width: 180, height: 360 });
  await page.keyboard.press("Shift+1");
  const field = frame(copy.id).getByLabel("Frame width");
  await field.fill("220");
  await field.press("Enter");
  expect((await saved()).find(({ id }) => id === copy.id)!.width).toBe(220);
  await page.keyboard.press("Control+z");
  await until(async () => (await saved()).find(({ id }) => id === copy.id)?.width === 180);
  await name(copy.id).click();
  await page.keyboard.press("Delete");
  await until(async () => (await page.locator("[data-frame]").count()) === 3);
  await page.keyboard.press("Control+z");
  await until(async () => (await page.locator("[data-frame]").count()) === 4);
  expect((await saved()).find(({ id }) => id === copy.id)).toEqual(copy);
  await page.keyboard.press("Control+z");
  await until(async () => (await page.locator("[data-frame]").count()) === 3);
}, 30_000);

test("a right click on a frame's bar opens the frame's menu and acts on it", async () => {
  const menu = page.getByRole("menu", { name: "Frame" });

  await name("b").locator("..").click({ button: "right" });
  await menu.waitFor();
  expect(await page.locator("[data-frame-selected]").count()).toBe(1);
  await menu.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await menu.waitFor({ state: "hidden" });
  await until(async () => (await page.locator("[data-frame]").count()) === 4);
  const copy = (await saved()).find(({ id }) => !starting.some((frame) => frame.id === id))!;
  expect(copy).toMatchObject({ x: 900, y: 0, width: 180, height: 360 });
}, 30_000);

test("the command list tidies by page and width and downloads the selected frame as PNG", async () => {
  await seed([
    { id: "a", path: "/second", width: 240, height: 360, x: 0, y: 0 },
    { id: "b", path: "/first", width: 300, height: 360, x: 320, y: 120 },
    { id: "c", path: "/first", width: 180, height: 360, x: 700, y: 0 },
  ]);
  await command("Tidy frames");
  await at({ c: { x: 0, y: 0 }, b: { x: 260, y: 0 }, a: { x: 0, y: 520 } });
  await page.keyboard.press("Shift+1");
  await name("c").click();
  const download = page.waitForEvent("download");
  await command("Save a picture");
  const file = await (await download).path();
  const header = new DataView(await Bun.file(file!).arrayBuffer());
  expect([header.getUint32(16), header.getUint32(20)]).toEqual([180, 360]);
}, 30_000);

test("new pages and themes find free places without reloading existing frames", async () => {
  await page.locator("iframe").evaluateAll((frames) =>
    frames.forEach((frame) => {
      frame.contentDocument!.documentElement.dataset.frameLifetime = "kept";
    }),
  );
  await name("a").click();
  await page.keyboard.press("Control+\\");
  await page.getByRole("button", { name: "Add frame", exact: true }).click();
  await page.getByRole("button", { name: "Phone 390" }).click();
  await until(async () => (await saved()).length === 4);
  expect((await saved()).at(-1)).toMatchObject({ x: 900, y: 0, width: 390 });
  await page.keyboard.press("Control+z");
  await until(async () => (await saved()).length === 3);
  await page.keyboard.press("Shift+1");
  await frame("a").hover();
  await frame("a").getByRole("button", { name: "Open in dark" }).click();
  await until(async () => (await saved()).length === 4);
  const opened = (await saved()).find(({ id }) => !starting.some((frame) => frame.id === id))!;
  expect(opened).toMatchObject({ x: 900, y: 0, width: 180 });
  for (const { id } of starting) {
    expect(
      await frame(id)
        .locator("iframe")
        .evaluate((frame) => frame.contentDocument!.documentElement.dataset.frameLifetime),
      id,
    ).toBe("kept");
  }
  await frame(opened.id).hover();
  await frame(opened.id).getByRole("button", { name: "Remove frame" }).click();
  await until(async () => (await saved()).length === 3);
  await page.keyboard.press("Control+z");
  await until(async () => (await saved()).length === 4);
  await page.keyboard.press("Control+z");
  await until(async () => (await saved()).length === 3);
}, 30_000);

test("a resize drag cancels or undoes as one step, and an empty canvas stays empty", async () => {
  const edge = frame("a").locator('[data-edge="width height"]');
  const origin = (await edge.boundingBox())!;
  const scale = (await frame("a").locator("iframe").boundingBox())!.width / 180;
  // Its corner on the frame stays, whatever size it takes once the zoom rests.
  const start = { x: origin.x + 2, y: origin.y + 2 };
  for (const cancel of [true, false]) {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 40 * scale, start.y + 50 * scale, { steps: 4 });
    if (cancel) await page.keyboard.press("Escape");
    await page.mouse.up();
    if (!cancel) {
      expect((await saved())[0]).toMatchObject({ width: 220, height: 410 });
      await page.keyboard.press("Control+z");
    }
    await until(async () => (await saved())[0]!.width === 180);
    expect((await saved())[0]).toMatchObject({ width: 180, height: 360 });
  }

  // A frame that grows into its neighbours moves them, and shrunk again within
  // the drag it lets them return.
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 240 * scale, start.y, { steps: 4 });
  await at({ a: { x: 0, y: 0 }, b: { x: 500, y: 0 }, c: { x: 820, y: 0 } });
  await page.mouse.move(start.x, start.y, { steps: 4 });
  await at({ a: { x: 0, y: 0 }, b: { x: 320, y: 0 }, c: { x: 640, y: 0 } });
  await page.mouse.up();

  await name("a").click();
  await name("b").click({ modifiers: ["Shift"] });
  await name("c").click({ modifiers: ["Shift"] });
  await page.keyboard.press("Delete");
  await until(async () => (await saved()).length === 0);
  await page.reload();
  await page.locator("[data-surface]").waitFor();
  expect(await page.locator("[data-frame]").count()).toBe(0);
  await page.keyboard.press("Control+z");
  await until(async () => (await page.locator("[data-frame]").count()) === 3);
}, 30_000);

test("the card of the selected frames sets their size, each change as one step", async () => {
  const card = page.locator("[data-frame-card]");
  const width = card.getByRole("textbox", { name: "Frame width" });
  const widths = async () => (await saved()).map((frame) => frame.width);
  // The seed hides the panels, and the card with them.
  await page.keyboard.press("Control+\\");

  await name("a").click();
  await width.focus();
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Enter");
  await until(async () => (await widths())[0] === 200);
  await page.keyboard.press("Control+z");
  await until(async () => (await widths())[0] === 180);

  // What is typed belongs to the frame it was typed for.
  await width.fill("240");
  await name("b").click();
  await until(async () => Bun.deepEquals(await widths(), [240, 180, 180]));

  await name("a").click({ modifiers: ["Shift"] });
  expect(await width.getAttribute("placeholder")).toBe("Mixed");
  await card.getByRole("button", { name: /^Tablet/ }).click();
  await until(async () => Bun.deepEquals(await widths(), [768, 768, 180]));
  await page.keyboard.press("Control+z");
  await until(async () => Bun.deepEquals(await widths(), [240, 180, 180]));
}, 30_000);

test("the versions an opening draws are one step, and undo puts back the shown heading", async () => {
  const file = path.join(canvas.root, "src/App.tsx");
  const before = await Bun.file(file).text();
  const version = (name: string, rest = "") =>
    `<h1 data-lienzo-variation="title" data-lienzo-version="${name}" className="flex"${rest}>${name}</h1>`;
  const shown = (frame: string) =>
    page.frameLocator(`[data-frame="${frame}"] iframe`).locator("h1:visible");
  try {
    await save(
      file,
      before.replace(
        "<h1 className={tone}>Fixture</h1>",
        [version("original"), version("tighter", " hidden"), version("wide", " hidden")].join(""),
      ),
    );
    await frame("a").getByTitle("Open the 3 versions of title side by side").click();
    await until(async () => (await page.locator("[data-frame]").count()) === 5);
    await shown("a").getByText("original", { exact: true }).waitFor();

    // One undo puts back the frames and the heading the origin drew.
    await page.keyboard.press("Control+z");
    await until(async () => (await page.locator("[data-frame]").count()) === 3);
    expect((await saved()).find(({ id }) => id === "a")).not.toHaveProperty("shows");
    await shown("a").getByText("original", { exact: true }).waitFor();

    // One redo opens them all again.
    await page.keyboard.press("Control+Shift+z");
    await until(async () => (await page.locator("[data-frame]").count()) === 5);
    const opened = (await saved()).filter(({ of }) => of === "a");
    for (const { id, shows } of opened) {
      await shown(id).getByText(shows!.version, { exact: true }).waitFor();
    }

    // They stand beside their origin. The frames in the way make room, and
    // come back when the versions close, but not the one moved meanwhile.
    expect(opened.map(({ x }) => x).toSorted()).toEqual([260, 520]);
    await at({ b: { x: 780, y: 0 }, c: { x: 1100, y: 0 } });
    await page.keyboard.press("Shift+1");
    await name("c").click();
    await page.keyboard.press("ArrowRight");
    await at({ c: { x: 1101, y: 0 } });
    await frame("a").getByRole("button", { name: "Close versions" }).click();
    await until(async () => (await page.locator("[data-frame]").count()) === 3);
    await at({ a: { x: 0, y: 0 }, b: { x: 320, y: 0 }, c: { x: 1101, y: 0 } });
  } finally {
    await save(file, before);
  }
}, 45_000);

test("a Shift press on a selected name drags on one axis, and drops it only unmoved", async () => {
  await name("a").click();
  const head = (await name("a").boundingBox())!;
  const iframe = frame("a").locator("iframe");
  const scale =
    (await iframe.boundingBox())!.width / (await iframe.evaluate((node) => node.offsetWidth));

  // Shift held before the press: the frame stays selected and the drag runs
  // on the axis it moved furthest.
  await page.keyboard.down("Shift");
  await page.mouse.move(head.x + 10, head.y + head.height / 2);
  await page.mouse.down();
  await page.mouse.move(head.x + 10 + 80 * scale, head.y + head.height / 2 + 20 * scale, {
    steps: 4,
  });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await at({ a: { x: 80, y: 0 } });
  expect(await frame("a").getAttribute("data-frame-selected")).not.toBeNull();

  // A Shift press that did not move leaves the selection on release.
  await name("a").click({ modifiers: ["Shift"] });
  await until(async () => (await page.locator("[data-frame-selected]").count()) === 0);
}, 30_000);

const guide = (key: string) => page.locator(`[data-guide-line="${key}"]`);

async function guidesAre(expected: string[]) {
  const shown = () =>
    page
      .locator("[data-guide-line]")
      .evaluateAll((lines) => lines.map((line) => line.getAttribute("data-guide-line")!));
  await until(async () => Bun.deepEquals((await shown()).toSorted(), expected.toSorted()));
}

// Control keeps the guide from stopping at an edge near the pointer.
async function pullGuide(ruler: "left" | "top", to: { x: number; y: number }) {
  const from = ruler === "left" ? { x: 8, y: to.y } : { x: to.x, y: 8 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.keyboard.down("Control");
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Control");
}

test("a guide pulled over a page scrolls with it, and one beside it stops the frames", async () => {
  await page.keyboard.press("Shift+R");
  const surface = (await frame("a").locator("iframe").boundingBox())!;
  const scale = surface.width / 180;
  const beside = (x: number, y: number) => ({
    x: surface.x + x * scale,
    y: surface.y + y * scale,
  });

  await pullGuide("top", beside(90, 120));
  await guidesAre(["a y 120"]);
  await pullGuide("left", beside(250, 120));
  await guidesAre(["a y 120", " x 250"]);

  const before = (await guide("a y 120").boundingBox())!.y;
  await frame("a")
    .locator("iframe")
    .evaluate((node: HTMLIFrameElement) => {
      node.contentDocument!.body.style.height = "2000px";
      node.contentWindow!.scrollTo({ top: 50, behavior: "instant" });
    });
  await until(async () => {
    const now = (await guide("a y 120").boundingBox())!.y;
    return Math.abs(before - now - 50 * scale) < 1.5;
  });

  // The right edge of the frame stops at the guide of the canvas.
  await startDrag("a", 67, 500);
  await drop();
  await at({ a: { x: 70, y: 500 } });

  await page.keyboard.press("Control+z");
  await at({ a: { x: 0, y: 0 } });
  await canvas.reload();
  await guidesAre(["a y 120", " x 250"]);
}, 30_000);

test("a guide is undone, moved by key and removed on its ruler", async () => {
  await page.keyboard.press("Shift+R");
  const surface = (await frame("a").locator("iframe").boundingBox())!;
  const scale = surface.width / 180;
  const to = { x: surface.x + 90 * scale, y: surface.y + 120 * scale };

  await pullGuide("top", to);
  await guidesAre(["a y 120"]);
  await page.keyboard.press("Control+z");
  await guidesAre([]);
  await page.keyboard.press("Control+Shift+z");
  await guidesAre(["a y 120"]);

  await guide("a y 120").focus();
  await page.keyboard.press("Shift+ArrowDown");
  await guidesAre(["a y 130"]);

  const moved = (await guide("a y 130").boundingBox())!;
  await page.mouse.move(to.x, moved.y + moved.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, 6, { steps: 4 });
  await page.mouse.up();
  await guidesAre([]);
}, 30_000);

test("panning does not measure the canvas once per frame", async () => {
  await seed(
    Array.from({ length: 10 }, (_, at) => ({
      id: `p${at}`,
      path: "/",
      width: 180,
      height: 360,
      x: at * 260,
      y: 0,
    })),
  );
  await page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>("[data-surface]")!;
    const measure = surface.getBoundingClientRect.bind(surface);
    const reads = { count: 0 };
    surface.getBoundingClientRect = () => {
      reads.count++;
      return measure();
    };
    (window as unknown as { rectReads: () => number }).rectReads = () => reads.count;
  });
  const reads = () =>
    page.evaluate(() => (window as unknown as { rectReads: () => number }).rectReads());

  const empty = await page.evaluate(() => {
    for (let y = 40; y < 860; y += 40) {
      for (let x = 40; x < 1360; x += 40) {
        const at = document.elementFromPoint(x, y);
        if (!at?.closest("[data-surface]")) continue;
        if (at.closest("[data-frame], button, dialog, aside, [data-note]")) continue;
        return { x, y };
      }
    }
    return undefined;
  });
  expect(empty).toBeDefined();

  const leftOf = async () => (await frame("p0").locator("iframe").boundingBox())!.x;
  for (let pans = 0; pans < 3; pans++) {
    const left = await leftOf();
    await page.mouse.move(empty!.x, empty!.y);
    await page.mouse.wheel(120, 0);
    await until(async () => (await leftOf()) !== left);
  }
  expect(await reads()).toBe(0);
}, 30_000);
