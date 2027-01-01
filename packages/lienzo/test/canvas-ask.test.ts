// What the canvas answers an agent: selection and frames over the CLI, the
// calls it refuses, and a frame's drawing as a file.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import type { Page } from "playwright-core";
import {
  bind,
  clearSelection,
  cli,
  inspector,
  openCanvas,
  phone,
  start,
  tree,
  type Canvas,
} from "./canvas.ts";

let canvas: Canvas;
let page: Page;

beforeAll(async () => {
  canvas = await openCanvas("react");
  page = canvas.page;
  bind(canvas);
}, 60_000);

afterAll(() => canvas?.close(), 60_000);

afterEach(async () => {
  await clearSelection();
  expect(tree()).toEqual({ head: start, status: "" });
});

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
}, 60_000);

// Vite answers /index.json with the app's page, which is no Storybook index.
test("a project without Storybook refuses story.list and shows no Stories tab", async () => {
  expect(cli("story.list")).toEqual({
    ok: false,
    reason: "the dev server serves no Storybook index.json; is the dev script storybook dev?",
  });
  expect(await page.getByRole("tab", { name: "Stories" }).count()).toBe(0);
}, 60_000);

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
}, 60_000);
