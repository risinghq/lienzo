// Versions an agent draws: they open side by side, a frame goes through its
// own, keeping one makes it the only one, and a frame takes any size.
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
    // The canvas sees the versions once Vite has sent the change to its page.
    await until(
      async () => (await phone().locator("[data-lienzo-version]").count()) === all.length,
    );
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
    // The shot is of a page of its own, which loads the change as soon as the
    // canvas's frames do.
    await until(
      async () => (await phone().locator(`[data-lienzo-variation="note-${id}"]`).count()) === 2,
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
    // The group is drawn once the change has reached the frame.
    await until(
      async () =>
        (await page
          .frameLocator("[data-frame=b] iframe")
          .locator("[data-lienzo-version]")
          .count()) === 2,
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
