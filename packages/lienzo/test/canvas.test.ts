import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import { PNG } from "pngjs";
import { API, FILES_CHANGED } from "../src/protocol.ts";
import { idAt, openCanvas, repo, save, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;
let root: string;
let page: Page;
const source = () => Bun.file(path.join(root, "src/App.tsx")).text();

function git(...args: string[]): string {
  const run = Bun.spawnSync(["git", ...args], { cwd: root });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());

  return run.stdout.toString();
}

beforeAll(async () => {
  canvas = await openCanvas("react");
  ({ root, page } = canvas);

  // The copy is its own repository, so a commit from the canvas lands there
  // and not in lienzo's.
  git("init", "--quiet");
  git("config", "user.name", "lienzo test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  git("add", ".");
  git("commit", "--quiet", "-m", "start");
  start = git("rev-parse", "HEAD").trim();
}, 60_000);

afterAll(() => canvas?.close());

// Each test undoes its own edits, so any one runs alone or in any order.
let start: string;

// A click on an element that is selected already changes nothing a test can wait
// for. The page tells the canvas of it a moment later, and that takes the focus
// out of the field the test is typing in by then.
async function clearSelection() {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await until(async () => {
    await page.keyboard.press("Escape");
    return (await inspector().count()) === 0;
  });
}

afterEach(async () => {
  await clearSelection();

  expect({
    head: git("rev-parse", "HEAD").trim(),
    status: git("status", "--porcelain"),
  }).toEqual({
    head: start,
    status: "",
  });
});

// The narrow frame, where the fixture's `md:` classes do not apply.
const phone = () => page.frameLocator("iframe").first();
const inspector = () => page.locator("[data-inspector]");
const elementAt = (line: number) => idAt(canvas, "src/App.tsx", line);
const layerAt = (line: number) =>
  page.locator(`[data-layers] [role=treeitem][data-at="${elementAt(line)}"]`);
const padding = () =>
  phone()
    .locator("#save")
    .evaluate((node) => getComputedStyle(node).paddingTop);

type Shown =
  | "color"
  | "height"
  | "left"
  | "marginTop"
  | "paddingTop"
  | "right"
  | "rowGap"
  | "top"
  | "width";

// Waits for a computed value in the first frames, one value per frame. A frame
// that reloads lacks the element for a moment.
async function framesShow(selector: string, property: Shown, ...values: string[]) {
  const shown = () =>
    page.evaluate(
      ({ selector, property, count }) =>
        [...document.querySelectorAll("iframe")].slice(0, count).map((frame) => {
          const node = frame.contentDocument?.querySelector(selector);
          return node ? getComputedStyle(node)[property] : null;
        }),
      { selector, property, count: values.length },
    );

  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(20)) {
    if (Bun.deepEquals(await shown(), values)) return;
  }
  expect(await shown()).toEqual(values);
}

// Waits for an edit to reach the source. When it does not, the failure shows
// the canvas's notice beside the source, which tells a refused edit from one
// that never ran.
//
// A frame that shows a typed value does not prove the write: it shows the value
// before the edit is answered.
async function sourceBecomes(expected: string, read = source) {
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; await Bun.sleep(50)) {
    if ((await read()) === expected) return;
  }
  const notice = await page.locator("[data-notice]").allTextContents();
  expect({ source: await read(), notice }).toEqual({
    source: expected,
    notice: [],
  });
}

const reload = () => canvas.reload();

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
});

test("a click in a frame selects the element and does not reach the page", async () => {
  await phone().locator("#save").click();
  await inspector().getByText("<button>").waitFor();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  expect(await page.locator("[data-selection]").textContent()).toStartWith("button ");
  expect(await phone().locator("#save").textContent()).toBe("Saved 0");
}, 30_000);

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
}, 30_000);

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

    // The panel reads nothing from source for an element the source lacks.
    await Bun.sleep(500);
    expect(await page.locator("[data-notice]").count()).toBe(0);
  } finally {
    await reload();
  }
}, 30_000);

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

async function centreOf(locator: ReturnType<Page["locator"]>) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const scaleOf = () =>
  page
    .locator("iframe")
    .first()
    .evaluate((node) => node.getBoundingClientRect().width / (node as HTMLElement).offsetWidth);

// A wheel over a frame zooms by message, so the zoom ends after the last turn.
async function zoomInOn(locator: ReturnType<Page["locator"]>, turns: number) {
  const wanted = Math.min(4, (await scaleOf()) * Math.exp((120 * turns) / 200));
  const at = await centreOf(locator);
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down("Control");
  for (let left = turns; left > 0; left--) await page.mouse.wheel(0, -120 * Math.min(left, 1));
  await page.keyboard.up("Control");

  for (const deadline = Date.now() + 5000; Date.now() < deadline; await Bun.sleep(20)) {
    if (Math.abs((await scaleOf()) - wanted) < 0.001) return;
  }
  throw new Error(`the canvas never zoomed to ${wanted}, it is at ${await scaleOf()}`);
}

// Drags a handle down by pixels of the page, and keeps the button held.
// Presses a handle and returns where. The handles follow a zoom a frame late,
// and a hover waits until the handle is still.
async function hold(handle: ReturnType<Page["locator"]>) {
  await handle.hover();
  const at = await centreOf(handle);
  await page.mouse.down();

  return at;
}

async function dragDown(handle: ReturnType<Page["locator"]>, pixels: number) {
  const scale = await scaleOf();
  const from = await hold(handle);
  await page.mouse.move(from.x, from.y + pixels * scale, { steps: 5 });
}

// A point between the first two frames.
async function gap() {
  const [a, b] = [
    (await page.locator("iframe").nth(0).boundingBox())!,
    (await page.locator("iframe").nth(1).boundingBox())!,
  ];
  return { x: (a.x + a.width + b.x) / 2, y: a.y + a.height / 2 };
}

function cli(...args: string[]) {
  const done = Bun.spawnSync(["bun", path.join(repo, "src/cli.ts"), ...args, "--root", root]);

  return JSON.parse(done.stdout.toString()) as unknown;
}

test("an agent reads the canvas's selection and frames through the CLI", async () => {
  await phone().locator("#save").click();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  expect(cli("selection.get")).toEqual({
    ok: true,
    changed: [],
    data: { frame: "a", at: "src/App.tsx:11:7", index: 0, count: 1 },
  });
  expect(cli("frame.list")).toEqual({
    ok: true,
    changed: [],
    data: [
      {
        id: "a",
        path: "/",
        url: new URL("/", page.url()).href,
        width: 390,
        height: 844,
      },
      {
        id: "b",
        path: "/",
        url: new URL("/", page.url()).href,
        width: 1280,
        height: 800,
      },
    ],
  });

  const second = await page.context().browser()!.newPage();
  const listening = second.waitForResponse((reply) => reply.url().includes("api/events?"));
  await second.goto(page.url());
  await listening;
  expect(cli("selection.get")).toEqual({
    ok: false,
    reason: "2 canvases are open; close all but one",
  });
  await second.close();
}, 30_000);

// Vite answers /index.json with the app's page, which is no Storybook index.
test("a project without Storybook refuses story.list and shows no Stories tab", async () => {
  expect(cli("story.list")).toEqual({
    ok: false,
    reason: "the dev server serves no Storybook index.json; is the dev script storybook dev?",
  });
  expect(await page.getByRole("tab", { name: "Stories" }).count()).toBe(0);
}, 30_000);

test("an agent draws a frame to a PNG at the frame's size", async () => {
  const shot = cli("frame.screenshot", "--frame", "a") as {
    ok: true;
    data: { file: string };
  };
  const png = new DataView(await Bun.file(shot.data.file).arrayBuffer());

  // A PNG's header holds its width and height at bytes 16 and 20.
  expect([png.getUint32(16), png.getUint32(20)]).toEqual([390, 844]);
  expect(cli("frame.screenshot", "--frame", "z")).toEqual({
    ok: false,
    reason: 'the canvas has no frame "z"',
  });
}, 30_000);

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
}, 30_000);

test("a computed class shows as not editable", async () => {
  await phone().locator("h1").click();
  await inspector().getByText("Code computes this element's classes").waitFor();
  expect(await inspector().locator("input[name=class]").count()).toBe(0);
}, 30_000);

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
}, 30_000);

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
}, 30_000);

test("a refused edit copies the exact edit and its reason for an agent", async () => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const before = await source();
  // Another element first, so the inspector reads #plain afresh instead of
  // finishing the read-back of the last test's edit over the typed text.
  await phone().locator("#save").click();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  const field = inspector().locator("textarea[name=text]");
  await field.fill("a {b}");
  await field.blur();

  await page.getByRole("status").getByRole("button", { name: "Copy for an agent" }).click();
  await page.getByRole("button", { name: "Copied" }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());

  expect(copied).toStartWith(`lienzo refused this edit to ${path.basename(root)}.`);
  expect(copied).toContain("\nElement: src/App.tsx:18:7\nCommand: text.set\n");
  expect(copied).toContain("\ntext: a {b}\nReason: ");
  expect(await source()).toBe(before);
}, 30_000);

test("a refused edit left for an agent becomes a note pinned to the element", async () => {
  await phone().locator("#save").click();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  await phone().locator("#plain").click();
  await inspector().getByText("src/App.tsx:18:7").waitFor();
  const field = inspector().locator("textarea[name=text]");
  await field.fill("a {b}");
  await field.blur();
  await page.getByRole("status").getByRole("button", { name: "Leave for an agent" }).click();

  await page.getByRole("button", { name: "Note 1", exact: true }).first().click();
  const note = page.locator("[data-note='1']");
  await note.getByText("src/App.tsx:18:7", { exact: true }).waitFor();
  await note.getByText("text: a {b}").waitFor();

  await note.getByRole("button", { name: "Done" }).click();
  await note.waitFor({ state: "detached" });
  await page.locator("[data-pin]").first().waitFor({ state: "detached" });
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

test("a token typed in the panel lands in the stylesheet and in the frame", async () => {
  await page.getByRole("tab", { name: "Tokens" }).click();
  const field = page.locator(`[data-tokens] input[name="--color-brand"]`);
  expect(await field.inputValue()).toBe("#0f172a");

  await field.fill("#00ff00");
  await field.press("Escape");
  expect(await field.inputValue()).toBe("#0f172a");

  await field.fill("#ff0000");
  await field.press("Enter");

  await framesShow("#brand", "color", "rgb(255, 0, 0)");
  expect(await Bun.file(path.join(root, "src/style.css")).text()).toContain(
    "--color-brand: #ff0000;",
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLInputElement>(`[data-tokens] input[name="--color-brand"]`)
        ?.value === "#0f172a",
  );
}, 30_000);

test("a theme's value of a token is edited under the token", async () => {
  const file = path.join(root, "src/style.css");
  const original = await Bun.file(file).text();
  const themed = `${original}\n@media (prefers-color-scheme: light) {\n  :root {\n    --color-brand: #00aa00;\n  }\n}\n`;

  await page.getByRole("tab", { name: "Tokens" }).click();
  await save(file, themed);
  const row = page.locator("[data-theme-value]");
  await row.getByText("system light").waitFor();

  await row.locator("input[name^='--color-brand']").fill("#ff0000");
  await page.keyboard.press("Enter");
  await framesShow("#brand", "color", "rgb(255, 0, 0)");
  await sourceBecomes(themed.replace("#00aa00", "#ff0000"), () => Bun.file(file).text());

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(themed, () => Bun.file(file).text());
  await save(file, original);
  await row.waitFor({ state: "detached" });
}, 30_000);

test("a page opens in dark beside itself, and dark gets a value from there", async () => {
  const file = path.join(root, "src/style.css");
  const original = await Bun.file(file).text();
  const themed = `${original}\n@media (prefers-color-scheme: dark) {\n  :root {\n    --color-brand: #00aa00;\n  }\n}\n\n.dark {\n  --spacing-gutter: 2rem;\n}\n`;
  const frames = page.locator("[data-frame]");
  const count = await frames.count();

  // Without it, Chrome tells every page the scheme the test asks for.
  await page.emulateMedia({ colorScheme: null });
  await save(file, themed);
  await page.getByRole("tab", { name: "Tokens" }).click();
  await page.locator("[data-theme-value]").first().waitFor();

  await frames.first().hover();
  await frames.first().getByRole("button", { name: "Open in dark" }).click();
  await until(async () => (await frames.count()) === count + 1);
  const dark = frames.nth(1);
  // Vite sends no update to a page that is still loading.
  await dark.locator("iframe").contentFrame().locator("html[data-hot]").waitFor();
  const brand = dark.locator("iframe").contentFrame().locator("#brand");
  const color = () => brand.evaluate((node) => getComputedStyle(node).color).catch(() => "");
  await until(async () => (await color()) === "rgb(0, 170, 0)");
  expect(
    await dark
      .locator("iframe")
      .contentFrame()
      .locator("html")
      .evaluate((node) => node.classList.contains("dark")),
  ).toBe(true);

  const missing = page.locator(
    "[data-theme-missing] input[name^='--color-brand']:not([type=color])",
  );
  await page.locator("[data-tokens]").getByText("brand", { exact: true }).hover();
  await page.getByRole("button", { name: "Add a value of --color-brand for dark" }).click();
  await missing.fill("#ff0000");
  await page.keyboard.press("Enter");
  await until(async () => (await color()) === "rgb(255, 0, 0)");
  await sourceBecomes(
    themed.replace("gutter: 2rem;", "gutter: 2rem;\n  --color-brand: #ff0000;"),
    () => Bun.file(file).text(),
  );

  await dark.getByLabel("Theme").selectOption("light");
  await until(async () => !["rgb(255, 0, 0)", "rgb(0, 170, 0)", ""].includes(await color()));

  await dark.hover();
  await dark.getByRole("button", { name: "Remove frame" }).click();
  await until(async () => (await frames.count()) === count);
  await save(file, original);
  await page.emulateMedia({ colorScheme: "light" });
}, 40_000);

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
}, 30_000);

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
  await inspector().getByRole("button", { name: "color picker", exact: true }).click();
  await page
    .getByRole("dialog", { name: "color picker", exact: true })
    .getByRole("button", { name: "--color-brand", exact: true })
    .click();
  await colorShows("var(--color-brand)");
  await page.keyboard.press("Escape");
  expect(await stylesheet()).toBe(original.replace("#0f172a", "var(--color-brand)"));
  await framesShow("#module", "color", "rgb(15, 23, 42)");
  await undo.click();
  await colorShows("#0f172a");
  expect(await stylesheet()).toBe(original);
}, 30_000);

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
    await button.click();
    const picker = page.getByRole("dialog", { name: "Text colour picker", exact: true });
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
}, 30_000);

test("arrow keys in the colour picker lead out of black, a step too small for hex at a time", async () => {
  const file = path.join(root, "src/card.module.css");
  const stylesheet = () => Bun.file(file).text();
  const original = await stylesheet();

  try {
    await save(file, original.replace("#0f172a", "#000000"));
    await phone().locator("#module").click();
    const field = inspector().locator("input[name=style-color]");
    await until(async () => (await field.inputValue()) === "#000000");
    await inspector().getByRole("button", { name: "Text colour picker", exact: true }).click();

    const surface = page.getByRole("slider", { name: "Lightness and chroma", exact: true });
    for (let step = 0; step < 10; step++) await surface.press("ArrowUp");
    await sourceBecomes(original.replace("#0f172a", "#030303"), stylesheet);
    await page.keyboard.press("Escape");
  } finally {
    await save(file, original);
  }
}, 30_000);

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
    await inspector().getByRole("button", { name: "color picker", exact: true }).click();
    const note = page
      .getByRole("dialog", { name: "color picker", exact: true })
      .getByRole("button", { name: "--color-note", exact: true });
    await note.waitFor();
    const shown = await note
      .locator("[aria-hidden] > *")
      .evaluate((swatch) => getComputedStyle(swatch).backgroundColor);
    expect(shown).toBe("rgb(15, 23, 42)");
    await page.keyboard.press("Escape");
  } finally {
    await save(file, original);
  }
}, 30_000);

test("a CSS module rule edited in the inspector lands in the stylesheet and in the frame", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const styled = (property: "color" | "marginTop", value: string) =>
    framesShow("#module", property, value);

  await phone().locator("#module").click();
  await inspector().getByText("src/card.module.css").waitFor();
  const named = inspector().getByText(".card", { exact: true });
  expect(await named.and(page.locator("[data-writes]")).count()).toBe(1);
  expect(await named.and(page.locator(":not([data-writes])")).count()).toBe(1);

  const original = await stylesheet();
  const field = inspector().locator("input[name=color]");
  expect(await field.inputValue()).toBe("#0f172a");
  await field.fill("");
  await field.pressSequentially("#ff0000");
  expect(await stylesheet()).toBe(original);
  await field.blur();

  await styled("color", "rgb(255, 0, 0)");
  expect(await stylesheet()).toBe(original.replace("color: #0f172a;", "color: #ff0000;"));

  // One undo returns the original value: typing wrote no partial value.
  await page.getByRole("button", { name: "Undo" }).click();
  await styled("color", "rgb(15, 23, 42)");
  expect(await stylesheet()).toBe(original);
  await page.getByRole("button", { name: "Redo" }).click();
  await styled("color", "rgb(255, 0, 0)");

  const add = inspector().locator("input[name=declaration]");
  await add.fill("margin-top: 12px;");
  await add.press("Enter");

  await styled("marginTop", "12px");
  expect(await stylesheet()).toBe(
    original.replace("color: #0f172a;", "color: #ff0000;\n  margin-top: 12px;"),
  );
  expect(await add.inputValue()).toBe("");

  // Two writes in quick succession: the frame shows the second.
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await styled("color", "rgb(15, 23, 42)");
  expect(await stylesheet()).toBe(original);
}, 30_000);

test("a declaration being typed survives a read that changes its rule", async () => {
  const file = path.join(root, "src/card.module.css");
  const original = await Bun.file(file).text();
  const colorShows = (value: string) =>
    page.waitForFunction(
      (value) =>
        document.querySelector<HTMLInputElement>("[data-inspector] input[name=color]")?.value ===
        value,
      value,
    );

  await phone().locator("#module").click();
  await colorShows("#0f172a");
  const add = inspector().locator("input[name=declaration]");
  await add.fill("gap: 4px");

  await save(file, original.replace("color: #0f172a;", "color: #00ff00;"));
  await colorShows("#00ff00");
  expect(await add.inputValue()).toBe("gap: 4px");

  await add.fill("");
  await save(file, original);
  await colorShows("#0f172a");
}, 30_000);

// Writing a file's own text again gets no hot update, since the page already
// holds that stylesheet, so only the dev server can tell the canvas.
test("the dev server tells the canvas when a file a command read is written", async () => {
  const file = path.join(root, "src/card.module.css");
  await phone().locator("#module").click();
  await inspector().locator("input[name=color]").waitFor();

  type Listening = typeof globalThis & { heard?: Promise<void> };
  await page.evaluate(
    ({ events, name }) =>
      new Promise<void>((opened) => {
        const stream = new EventSource(events);
        stream.onopen = () => opened();
        (globalThis as Listening).heard = new Promise((heard) =>
          stream.addEventListener(name, () => {
            stream.close();
            heard();
          }),
        );
      }),
    { events: `${API}events`, name: FILES_CHANGED },
  );

  await save(file, await Bun.file(file).text());
  await page.evaluate(() => (globalThis as Listening).heard);
}, 30_000);

// The fixture's `.narrow` has a rule in `@media (max-width: 640px)`, which
// holds in the phone frame and not in the wide one.
test("in the phone frame, a style field writes the CSS module rule its @media holds", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  // Every frame swaps the module's stylesheet on an update, and reads 0px in
  // between, so a frame is read only once each shows its padding.
  const padded = (phone: string, wide: string) => framesShow("#narrow", "paddingTop", phone, wide);
  const original = await stylesheet();

  await phone().locator("#narrow").click();
  await inspector().locator("[data-condition]", { hasText: "@media (max-width: 640px)" }).waitFor();
  const narrow = inspector().getByRole("radio", {
    name: "Only with @media (max-width: 640px)",
  });
  expect(await narrow.getAttribute("aria-checked")).toBe("true");

  const field = inspector().locator("input[name=style-padding-top]");
  expect(await field.inputValue()).toBe("2px");
  await field.fill("6px");
  await field.blur();

  await padded("6px", "4px");
  await sourceBecomes(original.replace("padding-top: 2px", "padding-top: 6px"), stylesheet);

  await inspector().getByRole("radio", { name: "All screens" }).click();
  await field.fill("10px");
  await field.blur();

  await padded("6px", "10px");
  await sourceBecomes(
    original
      .replace("padding-top: 2px", "padding-top: 6px")
      .replace("padding-top: 4px", "padding-top: 10px"),
    stylesheet,
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await padded("2px", "4px");
  expect(await stylesheet()).toBe(original);
}, 30_000);

test("in the wide frame, a style field opens an @media block for a rule that has none", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/card.module.css")).text();
  const padded = (phone: string, wide: string) => framesShow("#module", "paddingTop", phone, wide);
  const checked = (name: string) =>
    inspector().getByRole("radio", { name, checked: true }).waitFor();
  const original = await stylesheet();

  await page.frameLocator("iframe").nth(1).locator("#module").click();
  await checked("All screens");
  await inspector().getByRole("radio", { name: "From 1280 px" }).click();

  const field = inspector().locator("input[name=style-padding-top]");
  await field.fill("12px");
  await field.blur();

  await padded("4px", "12px");
  await checked("Only with @media (min-width: 1280px)");
  await field.fill("14px");
  await field.blur();

  await padded("4px", "14px");
  await sourceBecomes(
    original.replace(
      "\n}\n\n.narrow",
      "\n}\n\n@media (min-width: 1280px) {\n  .card {\n    padding-top: 14px;\n    padding-bottom: 14px;\n  }\n}\n\n.narrow",
    ),
    stylesheet,
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await padded("4px", "4px");
  expect(await stylesheet()).toBe(original);
}, 30_000);

// `#plain` is about 390px wide in the phone frame and 1280px in the wide one.
test("a rule under @container shows and is written where its container matches", async () => {
  const file = path.join(root, "src/plain.css");
  const original = await Bun.file(file).text();
  const start = `${original}
body {
  container: page / inline-size;
}

@container page (width > 900px) {
  #plain {
    word-spacing: 3px;
  }

  @supports (display: grid) {
    @container (width < 200px) {
      #plain {
        word-spacing: 9px;
      }
    }
  }
}

@container page (width < 600px) {
  #plain {
    word-spacing: 1px;
  }
}
`;
  const conditions = inspector().locator("[data-condition]");
  const shows = (condition: string) => conditions.getByText(condition, { exact: true }).waitFor();

  try {
    await save(file, start);
    await framesShow("#plain", "wordSpacing", "1px", "3px");

    await phone().locator("#plain").click();
    await shows("@container page (width < 600px)");
    expect(await conditions.count()).toBe(1);

    await page.frameLocator("iframe").nth(1).locator("#plain").click();
    await shows("@container page (width > 900px)");
    expect(await conditions.count()).toBe(1);

    const field = inspector().locator("input[name=word-spacing]");
    await field.fill("5px");
    await field.blur();
    await framesShow("#plain", "wordSpacing", "1px", "5px");
    expect(await Bun.file(file).text()).toBe(start.replace("3px", "5px"));

    await page.getByRole("button", { name: "Undo" }).click();
    await framesShow("#plain", "wordSpacing", "1px", "3px");
  } finally {
    await save(file, original);
  }
  await reload();
}, 30_000);

// A hot update swaps a module's stylesheet. An element selected while its
// sheet is out shows that sheet's rules once the sheet is back.
test("the inspector shows a rule whose stylesheet arrives after the selection", async () => {
  const sheet = 'style[data-vite-dev-id$="card.module.css"]';
  await phone()
    .locator(sheet)
    .evaluate((style) => {
      (window as unknown as { held: Element }).held = style;
      style.remove();
    });

  await phone().locator("#narrow").click();
  await inspector().locator("input[name=style-padding-top]").waitFor();
  expect(await inspector().locator("[data-condition]").count()).toBe(0);

  await phone()
    .locator("head")
    .evaluate((head) => head.append((window as unknown as { held: Element }).held));
  await inspector().locator("[data-condition]", { hasText: "@media (max-width: 640px)" }).waitFor();
  await inspector().getByRole("radio", { name: "All screens" }).waitFor();
}, 30_000);

test("a plain stylesheet's rule that no class names is found in the page and written", async () => {
  const stylesheet = () => Bun.file(path.join(root, "src/plain.css")).text();

  await phone().locator("#plain").click();
  await inspector().getByText("src/plain.css").waitFor();
  expect(await inspector().getByText("main > #plain", { exact: true }).count()).toBe(1);

  // The rule's own section: in a Tailwind project the style fields write a class.
  const add = inspector().locator("input[name=declaration]");
  await add.fill("margin-top: 6px;");
  await add.press("Enter");

  await framesShow("#plain", "marginTop", "6px");
  expect(await stylesheet()).toBe(
    "main > #plain {\n  letter-spacing: 1px;\n  margin-top: 6px;\n}\n",
  );

  await page.getByRole("button", { name: "Undo" }).click();
  await framesShow("#plain", "marginTop", "0px");
  expect(await stylesheet()).toBe("main > #plain {\n  letter-spacing: 1px;\n}\n");
}, 30_000);

test("the rules of a drawn ::before are listed and written", async () => {
  const file = path.join(root, "src/plain.css");
  const text = () => Bun.file(file).text();
  const original = await text();
  const start = `${original}
body {
  container: page / inline-size;
}
#plain:before,
#plain::after {
  content: "*";
  opacity: 0.5;
}
#plain::after {
  content: none;
  opacity: 0.6;
}
@container page (width < 600px) {
  #plain::before {
    opacity: 0.7;
  }
}
@container page (width > 900px) {
  #plain::before {
    opacity: 0.8;
  }
}
`;
  const opacity = () =>
    phone()
      .locator("#plain")
      .evaluate((node) => getComputedStyle(node, "::before").opacity);
  const fields = inspector().locator("input[name=opacity]");

  try {
    await save(file, start);
    await until(async () => (await opacity()) === "0.7");

    await phone().locator("#plain").click();
    await inspector().getByText("#plain::before", { exact: true }).waitFor();
    // Not the rule of `::after`, which draws nothing, nor the wide frame's.
    expect(
      await fields.evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value)),
    ).toEqual(["0.5", "0.7"]);

    await fields.last().fill("0.9");
    await fields.last().blur();
    await until(async () => (await opacity()) === "0.9");
    expect(await text()).toBe(start.replace("0.7", "0.9"));

    await page.getByRole("button", { name: "Undo" }).click();
    await until(async () => (await opacity()) === "0.7");
  } finally {
    await save(file, original);
  }
  await reload();
}, 30_000);

// Chrome drops the rule with Firefox's pseudo-element, and states the last
// selector as `#plain:not([hidden="until-found"])`.
test("a rule is found past one the browser drops, under a selector it writes its own way", async () => {
  const file = path.join(root, "src/plain.css");
  const original = await Bun.file(file).text();
  const start = `${original}
@import url("data:text/css;base64,");
.track::-moz-range-thumb {
  color: red;
}
.quote:before {
  content: "} a { b;";
  background: url(data:image/gif;base64,R0lGODlhAQABAAAAACw=);
  &:hover {
    color: red;
  }
}
@media screen {
  .track::-moz-range-track {
    color: red;
  }
  /* The one { to find; */
  #plain:not([hidden=until-found]) {
    word-spacing: 3px;
  }
}
`;

  try {
    await save(file, start);
    await framesShow("#plain", "wordSpacing", "3px", "3px");

    await phone().locator("#plain").click();
    await inspector().getByText("#plain:not([hidden=until-found])", { exact: true }).waitFor();
  } finally {
    await save(file, original);
  }
  await reload();
}, 30_000);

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
}, 30_000);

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

  // The first edit travels slower than the second, which must still land last.
  const answer = Promise.withResolvers<void>();
  let held = 0;
  await page.route(runs, async (route) => {
    const isFirst = held++ === 0;
    await answer.promise;
    if (isFirst) await Bun.sleep(300);
    await route.continue();
  });
  await type("20px");
  await framesShow("#save", "paddingTop", "20px");
  await type("28px");
  await framesShow("#save", "paddingTop", "28px");
  expect(await source()).toBe(before);

  answer.resolve();
  await sourceBecomes(before.replace("text-white md:p-3", "text-white md:p-3 py-7"));
  await page.unroute(runs);
  expect(await padding()).toBe("28px");

  const refusal = Promise.withResolvers<void>();
  await page.route(runs, async (route) => {
    await refusal.promise;
    await route.fulfill({ json: { ok: false, reason: "not now" } });
  });
  await type("40px");
  await framesShow("#save", "paddingTop", "40px");
  refusal.resolve();
  await framesShow("#save", "paddingTop", "28px");
  await page.unroute(runs);

  const undo = page.getByRole("button", { name: "Undo" });
  await undo.click();
  await sourceBecomes(before.replace("text-white md:p-3", "text-white md:p-3 py-5"));
  await undo.click();
  await sourceBecomes(before);
  await framesShow("#save", "paddingTop", "8px");
}, 30_000);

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
}, 30_000);

const alsoSelected = () => page.locator("[data-also-selected]");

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

test("the inspector sets the props of the component that drew an element", async () => {
  const badges = () => Bun.file(path.join(root, "src/Badges.tsx")).text();
  const before = await badges();
  const toned = before.replace("id={name}>", 'id={name} tone="loud">');
  const props = page.locator("[data-component]");
  const tone = props.locator("select[name=tone]");
  const calm = await phone()
    .locator("#two")
    .evaluate((node) => getComputedStyle(node).color);

  await phone().locator("#two").click();
  await props.getByText("src/Badges.tsx:7:9").waitFor();
  expect(await tone.locator("option").allTextContents()).toEqual([
    "calm (default)",
    "calm",
    "loud",
  ]);
  expect(await props.getByText("computed").count()).toBe(1);

  await tone.selectOption("loud");
  await sourceBecomes(toned, badges);
  await page.waitForFunction((calm) => {
    const frame = document.querySelector("iframe")!.contentDocument!;
    return ["#one", "#two"].every(
      (id) => getComputedStyle(frame.querySelector(id)!).color !== calm,
    );
  }, calm);
  // The mark that leads here stays in React and out of the page.
  const names = await phone()
    .locator("#two")
    .evaluate((node) => node.getAttributeNames().sort());
  expect(names).toEqual(["class", "data-lz", "id"]);

  // Once the first edit is written, every read of the source answers late, so
  // the ones that hold its value land after the click that takes it back.
  const strong = props.locator("input[name=strong]");
  const reads = `**${API}read`;
  const runs = `**${API}run`;
  const read = Promise.withResolvers<void>();
  const taken = Promise.withResolvers<void>();
  const written = Promise.withResolvers<void>();
  let edits = 0;
  await page.route(runs, async (route) => {
    if (++edits === 1) {
      const answer = await route.fetch();
      await page.route(reads, async (late) => {
        const found = await late.fetch();
        await read.promise;
        await late.fulfill({ response: found });
      });
      return route.fulfill({ response: answer });
    }

    taken.resolve();
    await written.promise;
    await route.continue();
  });
  await strong.click();
  await sourceBecomes(toned.replace('"loud">', '"loud" strong>'), badges);
  await phone().locator("#two b").waitFor();
  await strong.click();

  read.resolve();
  await taken.promise;
  expect(await strong.isChecked()).toBe(false);

  written.resolve();
  await sourceBecomes(toned, badges);
  await phone().locator("#two b").waitFor({ state: "detached" });
  await page.unrouteAll({ behavior: "wait" });
  expect(await strong.isChecked()).toBe(false);

  // React skips a memoized component whose props are equal, so this one keeps
  // the mark it had before the edit.
  await tone.selectOption("");
  await sourceBecomes(before, badges);
  await framesShow("#two", "color", calm);
  await tone.selectOption("calm");
  await sourceBecomes(before.replace("id={name}>", 'id={name} tone="calm">'), badges);
  await phone().locator("#memoized").click();
  await props.getByText("src/Badges.tsx:11:7").waitFor();

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before, badges);
  await props.getByText("src/Badges.tsx:11:7").waitFor();
}, 30_000);

test("an agent's name is on what it edits and on the notes it has, in every frame", async () => {
  const before = await source();
  async function call(name: string, args: Record<string, string>) {
    const response = await fetch(new URL("/__lienzo/mcp", page.url()), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "user-agent": "tester/1.0 (cli)",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    expect(await response.json()).toMatchObject({ result: { isError: false } });
  }
  const outlines = page.locator("[data-agent=tester]");
  const outlined = (count: number) =>
    page.waitForFunction(
      (wanted) => document.querySelectorAll("[data-agent=tester]").length === wanted,
      count,
    );

  await call("class.set", { at: "src/App.tsx:11:7", class: "p-6" });
  await outlined(2);
  // The page moves while it takes the edit.
  async function onButton() {
    const button = await phone().locator("#save").boundingBox();
    const outline = await outlines.first().boundingBox();
    if (!button || !outline) return false;
    return Math.hypot(outline.x - button.x, outline.y - button.y) < 1;
  }
  while (!(await onButton())) await Bun.sleep(50);
  await outlined(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before);

  const left = { elements: `[{"at":"src/App.tsx:18:7"}]`, text: "louder" };
  await fetch(new URL("/__lienzo/api/run", page.url()), {
    method: "POST",
    body: JSON.stringify({ name: "note.add", params: left }),
  });
  const note = page.locator("[data-note]");
  await page.getByRole("tab", { name: "Notes" }).click();
  await note.getByText("Waits for an agent").waitFor();
  // Bun closes the stream of a response that nothing holds any more.
  const waits = await fetch(new URL("/__lienzo/api/events", page.url()), {
    headers: { "x-lienzo-actor": "agent", "x-lienzo-agent": "tester" },
  });
  await note.getByText("Next for tester").waitFor();
  await waits.body!.cancel();
  await note.getByText("Waits for an agent").waitFor();
  expect(await outlines.count()).toBe(0);
  const id = (await note.getAttribute("data-note"))!;
  await call("note.take", { id });
  await note.getByText("tester has it").waitFor();
  await outlined(2);

  const works = (doing: string) =>
    fetch(new URL("/__lienzo/api/working", page.url()), {
      method: "POST",
      headers: { "x-lienzo-actor": "agent", "x-lienzo-agent": "tester" },
      body: JSON.stringify({ note: Number(id), doing }),
    });
  await works("Editing App.tsx");
  await note.getByText("tester: Editing App.tsx").waitFor();
  await outlines.first().getByText("tester: Editing App.tsx").waitFor();
  await note.getByRole("button", { name: "Stop" }).click();
  await note.getByText("Waits for your reply").waitFor();
  await works("");
  await outlined(0);

  await note.getByRole("textbox").fill("go on");
  await note.getByRole("textbox").press("Enter");
  await note.getByText("Waits for an agent").waitFor();
  await call("note.take", { id });
  await note.getByText("tester has it").waitFor();
  await call("note.resolve", { id, text: "It is louder." });
  await outlined(0);
  await note.waitFor({ state: "detached" });
  await page.getByText(`tester finished note ${id}: It is louder.`).waitFor();
  await page.getByRole("button", { name: "Show note" }).click();
  // Other tests leave notes that are done too.
  await page.locator(`[data-note="${id}"]`).getByText("Done", { exact: true }).waitFor();
  await page.getByRole("button", { name: /^Hide done/ }).click();
}, 30_000);

test("a finished note shows its element before and after the work", async () => {
  const before = await source();
  const headers = { "x-lienzo-actor": "agent", "x-lienzo-agent": "tester" };
  async function post(route: string, body: unknown, as = {}) {
    const url = new URL(`${API}${route}`, page.url());
    const reply = await fetch(url, { method: "POST", headers: as, body: JSON.stringify(body) });
    expect(reply.status).toBe(200);
    return (await reply.json()) as { data: { id: number }; file: string | null };
  }
  const { data } = await post("run", {
    name: "note.add",
    params: {
      elements: `[{"at":"src/App.tsx:11:7"}]`,
      text: "bigger",
      page: "/",
      width: "390",
      height: "844",
    },
  });
  const id = `${data.id}`;
  const run = (name: string, params: object) => post("run", { name, params }, headers);

  await run("note.take", { id });
  const first = await post("draw", { note: data.id, when: "before" }, headers);
  await run("class.set", { at: "src/App.tsx:11:7", class: "p-6" });
  expect(await post("draw", { note: data.id, when: "before" }, headers)).toEqual(first);
  await run("note.resolve", { id });
  await post("draw", { note: data.id, when: "after" }, headers);

  await page.getByRole("tab", { name: "Notes" }).click();
  await page.getByRole("button", { name: /^Show done/ }).click();
  const heightOf = (name: string) =>
    page
      .locator(`[data-note="${id}"]`)
      .getByRole("img", { name })
      .evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        return image.naturalHeight;
      });
  expect(await heightOf("After")).toBeGreaterThan(await heightOf("Before"));

  await page.locator(`[data-note="${id}"]`).getByRole("button", { name: "Undo changes" }).click();
  await sourceBecomes(before);
  await page.getByRole("button", { name: /^Hide done/ }).click();
}, 40_000);

test("images and files chosen or pasted go with a note, and show in its thread", async () => {
  const drawn = (side: number) =>
    page.evaluate(async (size) => {
      const canvas = new OffscreenCanvas(size, 10);
      canvas.getContext("2d")!.fillRect(0, 0, size, 5);
      const blob = await canvas.convertToBlob();
      return [...new Uint8Array(await blob.arrayBuffer())];
    }, side);
  const png = async (name: string, side: number) => ({
    name,
    mimeType: "image/png",
    buffer: Buffer.from(await drawn(side)),
  });
  const removes = inspector().getByRole("button", { name: /^Remove image/ });

  await phone().locator("#save").click();
  const field = inspector().getByRole("textbox", { name: "Note for an agent" });
  const expected = page.waitForRequest((request) => request.url().endsWith(`${API}expect`));
  await field.fill("like this");
  // Its agent then finds the page open.
  expect((await expected).postDataJSON()).toEqual({ path: "/", width: 390, height: 844 });
  await inspector()
    .locator("input[type=file]")
    .setInputFiles([
      await png("a.png", 10),
      await png("wide.png", 4000),
      { name: "menu.csv", mimeType: "text/csv", buffer: Buffer.from("piña;3") },
    ]);
  await inspector().getByRole("button", { name: "Remove menu.csv" }).waitFor();
  await removes.first().click();
  await removes.nth(1).waitFor({ state: "detached" });
  expect(await field.evaluate((node) => node === document.activeElement)).toBe(true);

  await field.evaluate(
    (node, bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], "b.png", { type: "image/png" }));
      const paste = { clipboardData: data, bubbles: true, cancelable: true };
      node.dispatchEvent(new ClipboardEvent("paste", paste));
    },
    await drawn(20),
  );
  await field.press("Enter");

  await page.getByRole("tab", { name: "Notes" }).click();
  const note = page.locator("[data-note]").filter({ hasText: "like this" });
  const attached = note.locator("[data-attached] img");
  await attached.nth(1).waitFor();
  const widths = await attached.evaluateAll((images: HTMLImageElement[]) =>
    Promise.all(images.map((image) => image.decode().then(() => image.naturalWidth))),
  );
  expect(widths).toEqual([2000, 20]);
  const file = await note.getByRole("link", { name: "menu.csv" }).getAttribute("href");
  expect(await (await fetch(new URL(file!, page.url()))).text()).toBe("piña;3");
  await note.getByRole("button", { name: "Done" }).click();
  await note.waitFor({ state: "detached" });
}, 40_000);

test("a note half written stays while an agent moves its element", async () => {
  const before = await source();
  await page.keyboard.press("Escape");
  await inspector().waitFor({ state: "detached" });
  await phone().locator("#save").click();
  await inspector().getByText("src/App.tsx:11:7").waitFor();
  const field = inspector().getByRole("textbox", { name: "Note for an agent" });
  await field.fill("half a thought");

  try {
    await save(path.join(root, "src/App.tsx"), `// One more line.\n${before}`);
    await inspector().getByText("src/App.tsx:12:7").waitFor();
    await inspector().getByText("<button>").waitFor();
    expect(await field.inputValue()).toBe("half a thought");
    expect(await field.evaluate((node) => node === document.activeElement)).toBe(true);
  } finally {
    await field.fill("");
    await save(path.join(root, "src/App.tsx"), before);
  }
}, 30_000);

// The agent writes the versions by hand, as it would in its own editor.
test("an agent's versions open side by side, and keeping one makes it the only one", async () => {
  const before = await source();
  const heading = "<h1 className={tone}>Fixture</h1>";
  const version = (name: string, rest = "") =>
    `<h1 data-lienzo-variation="title" data-lienzo-version="${name}" className="flex"${rest}>${name}</h1>`;
  const all = [version("original"), version("tighter", " hidden"), version("wide", " hidden")];
  const shown = (frame: string) =>
    page.frameLocator(`[data-frame="${frame}"] iframe`).locator("h1:visible");

  try {
    await save(path.join(root, "src/App.tsx"), before.replace(heading, all.join("")));
    const opened = cli("variation.open", "--name", "title") as {
      data: { version: string; frame: string }[];
    };
    expect(opened.data.map(({ version }) => version)).toEqual(["original", "tighter", "wide"]);
    expect(await page.locator("iframe").count()).toBe(4);
    for (const { version, frame } of opened.data) {
      await shown(frame).getByText(version, { exact: true }).waitFor();
      expect(await shown(frame).count()).toBe(1);
    }

    // Asked again, it opens nothing twice, whichever frame the person is in.
    await page.getByRole("button", { name: /^Fit to window/ }).click();
    await page.frameLocator('[data-frame="b"] iframe').locator("#save").click();
    await inspector().getByText("Classes", { exact: true }).waitFor();
    expect(cli("variation.open", "--name", "title")).toEqual(opened);

    const { frame } = opened.data[1]!;
    const origin = opened.data[0]!.frame;
    await page.locator(`[data-frame="${frame}"]`).getByRole("button", { name: "Keep" }).click();
    await sourceBecomes(before.replace(heading, '<h1 className="flex">tighter</h1>'));
    await until(async () => (await page.locator("iframe").count()) === 2);
    await shown(origin).getByText("tighter", { exact: true }).waitFor();

    // Taken back, the versions are there to choose from again.
    await page.getByRole("status").getByRole("button", { name: "Restore" }).click();
    await sourceBecomes(before.replace(heading, all.join("")));
    await page
      .locator(`[data-frame="${origin}"]`)
      .getByRole("group", { name: "Versions of title" })
      .waitFor();
  } finally {
    await save(path.join(root, "src/App.tsx"), before);
  }

  await phone().locator("h1").getByText("Fixture").waitFor();
}, 60_000);

test("an agent draws the versions of a note after their opening animation, and resolving it opens them", async () => {
  const before = await source();
  const added = cli(
    "note.add",
    "--elements",
    '[{"at":"src/App.tsx:10:7"}]',
    "--text",
    "two ideas",
    "--versions",
    "2",
    "--page",
    "/",
    "--width",
    "390",
    "--height",
    "844",
  ) as { data: { id: number } };
  const id = String(added.data.id);
  const version = (name: string, rest = "") =>
    `<div data-lienzo-variation="note-${id}" data-lienzo-version="${name}" className="${name}"${rest} />`;
  const styles = await Bun.file(path.join(root, "src/style.css")).text();

  // The middle pixel of a PNG, where the version is.
  const middle = async (file: string) => {
    const png = Buffer.from(await Bun.file(file).arrayBuffer()).toString("base64");
    return page.evaluate(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      context.drawImage(image, 0, 0);
      return [...context.getImageData(image.width / 2, image.height / 2, 1, 1).data.slice(0, 3)];
    }, `data:image/png;base64,${png}`);
  };

  try {
    await save(
      path.join(root, "src/style.css"),
      `${styles}
.original, .late { position: fixed; inset: 0; background: rgb(0 0 255); }
.late { background: rgb(255 0 0); animation: late 60s both; }
@keyframes late { from { opacity: 0; } }`,
    );
    const both = version("original") + version("late", " hidden");
    await save(
      path.join(root, "src/App.tsx"),
      before.replace("<h1 className={tone}>Fixture</h1>", both),
    );

    const { data } = cli("note.screenshot", "--id", id, "--versions", "late, original") as {
      data: { files: string[] };
    };
    expect(await Promise.all(data.files.map(middle))).toEqual([
      [255, 0, 0],
      [0, 0, 255],
    ]);
    expect(cli("note.screenshot", "--id", id, "--versions", "late,none")).toMatchObject({
      ok: false,
      reason: expect.stringContaining(`the page draws no version "none" of "note-${id}"`),
    });

    const frames = await page.locator("iframe").count();
    await fetch(new URL(`${API}run`, page.url()), {
      method: "POST",
      headers: { "x-lienzo-actor": "agent", "x-lienzo-agent": "tester" },
      body: JSON.stringify({ name: "note.resolve", params: { id } }),
    });
    await page.getByRole("button", { name: "Close versions" }).click();
    await until(async () => (await page.locator("iframe").count()) === frames);
  } finally {
    await save(path.join(root, "src/App.tsx"), before);
    await save(path.join(root, "src/style.css"), styles);
    cli("note.resolve", "--id", id);
  }
}, 60_000);

test("a frame goes through its versions in place, and takes any size", async () => {
  const before = await source();
  const frame = page.locator("[data-frame=b]");
  const shown = page.frameLocator("[data-frame=b] iframe").locator("h1:visible");
  const inside = () =>
    frame
      .locator("iframe")
      .evaluate((node: HTMLIFrameElement) => [
        node.contentWindow!.innerWidth,
        node.contentWindow!.innerHeight,
      ]);
  const version = (name: string, rest = "") =>
    `<h1 data-lienzo-variation="title" data-lienzo-version="${name}"${rest}>${name}</h1>`;

  try {
    const both = version("original") + version("tighter", " hidden");
    await save(
      path.join(root, "src/App.tsx"),
      before.replace("<h1 className={tone}>Fixture</h1>", both),
    );
    const row = frame.getByRole("group", { name: "Versions of title" });
    await row.getByRole("button", { name: "tighter" }).click();
    await shown.getByText("tighter", { exact: true }).waitFor();
    expect(await shown.count()).toBe(1);
    expect(await page.locator("iframe").count()).toBe(2);
    await row.locator("[aria-pressed=true]").getByText("tighter").waitFor();

    await frame.getByRole("button", { name: "Keep" }).click();
    await sourceBecomes(before.replace("<h1 className={tone}>Fixture</h1>", "<h1>tighter</h1>"));
    await frame.getByRole("button", { name: "Keep" }).waitFor({ state: "detached" });
  } finally {
    await save(path.join(root, "src/App.tsx"), before);
  }

  await frame.getByLabel("Frame width").fill("500*2");
  await page.keyboard.press("Enter");
  expect(await inside()).toEqual([1000, 800]);

  await page.getByRole("button", { name: /^Fit to window/ }).click();
  const corner = (await frame.locator('[data-edge="width height"]').boundingBox())!;
  await page.mouse.move(corner.x + 4, corner.y + 4);
  await page.mouse.down();
  await page.mouse.move(corner.x - 46, corner.y - 46, { steps: 4 });
  await page.mouse.up();
  const [width, height] = await inside();
  expect(width).toBeLessThan(1000);
  expect(height).toBeLessThan(800);

  await frame.getByLabel("Frame width").fill("1280");
  await frame.getByLabel("Frame height").fill("800");
  await page.keyboard.press("Enter");
  expect(await inside()).toEqual([1280, 800]);
  await page.getByRole("button", { name: /^Fit to window/ }).click();
}, 60_000);

test("a wish dropped in a gap leaves a note, and its versions need no original", async () => {
  const before = await source();
  await page.getByRole("tab", { name: "Insert" }).click();
  await page.locator("[data-insert] button", { hasText: "Ask an agent" }).hover();
  await page.mouse.down();
  // The frame whose layers the Layers tab does not show.
  const wide = page.frameLocator("iframe").last();
  const box = (await wide.locator("#save").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2, { steps: 5 });
  await page.locator("[data-landing]").getByText("src/App.tsx").waitFor();
  await page.mouse.up();

  const wish = page.locator("[data-ask=wish]");
  await wish.getByLabel("Versions").selectOption("2");
  await wish.getByLabel("What should go here?").fill("a price");
  await page.keyboard.press("Enter");
  await wish.waitFor({ state: "detached" });
  expect(await source()).toBe(before);

  await page.getByRole("tab", { name: "Notes" }).click();
  const note = page.locator("[data-note]");
  await note.getByText("2 versions").waitFor();
  await note.getByText(/^(before|after|inside) src\/App\.tsx:/).waitFor();

  const version = (name: string, rest = "") =>
    `<b data-lienzo-variation="price" data-lienzo-version="${name}"${rest}>${name}</b>`;
  const heading = "<h1 className={tone}>Fixture</h1>";
  try {
    const both = version("card") + version("row", " hidden");
    await save(path.join(root, "src/App.tsx"), before.replace(heading, `${heading}\n${both}`));
    // The new source raised no error in place of what the note said.
    expect(await page.locator("[data-notice]").innerText()).toMatch(/^Note \d+ waits for an agent/);
    const opened = cli("variation.open", "--name", "price") as {
      data: { version: string; frame: string }[];
    };
    expect(opened.data.map(({ version }) => version)).toEqual(["card", "row"]);
    for (const { version, frame } of opened.data) {
      const drawn = page.frameLocator(`[data-frame="${frame}"] iframe`).locator("b:visible");
      await drawn.getByText(version, { exact: true }).waitFor();
      expect(await drawn.count()).toBe(1);
    }
    await page.getByRole("button", { name: "Close versions" }).click();
  } finally {
    await save(path.join(root, "src/App.tsx"), before);
  }

  await note.getByRole("button", { name: "Done" }).click();
  await note.waitFor({ state: "detached" });
}, 60_000);

// The widget a page would have: a loop of its own, an endless animation, and
// one the person has paused.
type Moving = { ticks: number; endless: Animation; paused: Animation; end: () => void };

test("a box drawn on a page leaves a note on the area, with what it covers", async () => {
  await page.getByRole("button", { name: /^Fit to window/ }).click();
  const first = (await phone().locator("#plain").boundingBox())!;
  const last = (await phone().locator("#brand").boundingBox())!;
  const drawn = page.locator("[data-area]");
  const ask = page.locator("[data-ask=area]");

  await page.keyboard.press("a");
  await page.mouse.move(first.x - 4, first.y - 4);
  await page.mouse.down();
  await page.mouse.move(first.x + first.width + 40, last.y + last.height + 4, { steps: 5 });
  await page.mouse.up();
  await ask.waitFor();
  // The page tells where the element that holds the area is a moment later.
  await until(async () => {
    const box = await drawn.boundingBox();
    return !!box && Math.hypot(box.x - (first.x - 4), box.y - (first.y - 4)) < 2;
  });

  // The form has the keys, with no press on it.
  await page.keyboard.type("one card for both");
  await page.keyboard.press("Enter");
  await ask.waitFor({ state: "detached" });

  const { data } = cli("note.list") as {
    data: { id: number; elements: { at: string }[]; area: { width: number } }[];
  };
  const { id, elements, area } = data[0]!;
  expect(elements.map(({ at }) => at)).toEqual([
    "src/App.tsx:9:5",
    "src/App.tsx:18:7",
    "src/App.tsx:19:7",
  ]);
  expect(area.width).toBeGreaterThan(40);

  const pin = (await page.locator(`[data-pin="${id}"]`).first().boundingBox())!;
  expect(Math.abs(pin.y - first.y)).toBeLessThan(20);
  expect(cli("note.screenshot", "--id", String(id))).toMatchObject({ ok: true });

  await page.keyboard.press("Escape");
  await drawn.waitFor({ state: "detached" });
  await page.getByRole("tab", { name: "Notes" }).click();
  const note = page.locator("[data-note]").filter({ hasText: "one card for both" });
  await note.getByTitle("Select its elements").click();
  await drawn.waitFor();

  await note.getByRole("button", { name: "Done" }).click();
  await note.waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
}, 40_000);

test("a page zoomed out below 25% stays drawn and holds still, and moves again after", async () => {
  const moving = await phone()
    .locator("body")
    .evaluateHandle((body): Moving => {
      const spin = () =>
        body.animate([{ outlineOffset: "0px" }, { outlineOffset: "1px" }], {
          duration: 500,
          iterations: Infinity,
        });
      const state = { ticks: 0, endless: spin(), paused: spin(), end: () => {} };
      state.paused.pause();

      let next = requestAnimationFrame(function tick() {
        state.ticks++;
        next = requestAnimationFrame(tick);
      });
      state.end = () => {
        cancelAnimationFrame(next);
        state.endless.cancel();
        state.paused.cancel();
      };

      return state;
    });
  const ticksIn = (ms: number) =>
    moving.evaluate(async (state, ms) => {
      const before = state.ticks;
      await new Promise((done) => setTimeout(done, ms));
      return state.ticks - before;
    }, ms);
  const plays = () =>
    moving.evaluate(({ endless, paused }) => [endless.playState, paused.playState]);
  const becomes = async (expected: string) => {
    for (const deadline = Date.now() + 6000; Date.now() < deadline; await Bun.sleep(50)) {
      if ((await plays())[0] === expected) return;
    }
    throw new Error(`the endless animation never became ${expected}`);
  };

  try {
    expect(await ticksIn(500)).toBeGreaterThan(10);

    await page.mouse.move(700, 880);
    await page.keyboard.down("Control");
    for (let turn = 0; turn < 6; turn++) await page.mouse.wheel(0, 120);
    await page.keyboard.up("Control");
    await becomes("paused");

    const slow = await ticksIn(2200);
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(5);
    const iframe = page.locator("iframe").first();
    expect(await iframe.evaluate((node) => getComputedStyle(node).contentVisibility)).toBe(
      "visible",
    );

    await page.getByRole("button", { name: /^Fit to window/ }).click();
    await becomes("running");
    expect(await plays()).toEqual(["running", "paused"]);
    expect(await ticksIn(500)).toBeGreaterThan(10);
  } finally {
    await page.getByRole("button", { name: /^Fit to window/ }).click();
    await moving.evaluate((state) => state.end());
  }
}, 30_000);

test("the Changes tab shows the edit's diff and commits it", async () => {
  await phone().locator("#save").click();
  await inspector().getByRole("button", { name: "8", exact: true }).first().click();
  await framesShow("#save", "paddingTop", "32px");

  await page.getByRole("tab", { name: "Changes" }).click();
  const change = page.locator(`[data-change="src/App.tsx"]`);
  await change.getByText("p-8", { exact: false }).waitFor();

  await page.getByRole("textbox", { name: "Commit message" }).fill("app: pad save");
  await page.getByRole("button", { name: "Create commit" }).click();
  await page
    .locator("[data-changes]")
    .getByText(/^Commit [0-9a-f]+: 1 file\.$/)
    .waitFor();

  expect(git("log", "-1", "--format=%s").trim()).toBe("app: pad save");
  expect(git("show", "--name-only", "--format=", "HEAD")).toContain("src/App.tsx");
  expect(git("status", "--porcelain", "--", "src/App.tsx")).toBe("");
  await change.waitFor({ state: "detached" });

  git("reset", "--quiet", "--hard", start);
  await framesShow("#save", "paddingTop", "8px", "12px");
}, 30_000);
