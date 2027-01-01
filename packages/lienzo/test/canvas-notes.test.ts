// Notes for an agent: a refused edit copies its reason or pins a note, a wish
// or a drawn area leaves one, an agent's name marks what it holds, and a
// finished note shows its element before and after.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import { API } from "../src/protocol.ts";
import {
  bind,
  clearSelection,
  cli,
  inspector,
  openCanvas,
  phone,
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
}, 60_000);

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
}, 60_000);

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
}, 60_000);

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
