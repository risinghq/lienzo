// The frames of a large canvas that do not run their page, on a real canvas.
import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page, Request } from "playwright-core";
import type { FramePicture } from "../src/protocol.ts";
import { framePictures } from "../src/serve/frame-pictures.ts";
import { openCanvas, save, until, type Canvas } from "./canvas.ts";

const MOST_LIVE = 8;
const COUNT = 10;

// Chrome and the dev server start cold for the first pictures, which takes 7 s
// beside another test file.
const DRAWN_MS = 20_000;

let canvas: Canvas;
let page: Page;

const running = () => page.locator("[data-frame]:has(iframe)");
const pictures = () => page.locator("[data-frame]:not(:has(iframe)) [data-frame-picture]");
const addresses = () =>
  pictures().evaluateAll((all) => all.map((image) => (image as HTMLImageElement).src));

beforeAll(async () => {
  canvas = await openCanvas("react");
  page = canvas.page;

  await page.evaluate((count) => {
    const frames = Array.from({ length: count }, (_, at) => ({
      id: `page-${at}`,
      path: `/?page=${at}`,
      width: 300,
      height: 400,
      x: (at % 5) * 340,
      y: Math.floor(at / 5) * 480,
    }));
    localStorage.setItem("lienzo.frames", JSON.stringify(frames));
  }, COUNT);
  await page.reload();
  await page.keyboard.press("Shift+1");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

test("a large canvas runs a few pages and shows a picture of each other one", async () => {
  await until(async () => (await pictures().count()) === COUNT - MOST_LIVE, DRAWN_MS);

  expect(await running().count()).toBe(MOST_LIVE);
}, 30_000);

test("an edit to a page's source draws its picture again", async () => {
  const before = await addresses();
  const file = path.join(canvas.root, "src/App.tsx");
  await save(file, (await Bun.file(file).text()).replace(">Fixture<", ">Redrawn<"));

  await until(
    async () => (await addresses()).every((address) => !before.includes(address)),
    DRAWN_MS,
  );
}, 30_000);

test("a click on a picture starts the page and selects what is there", async () => {
  const frame = await pictures()
    .first()
    .evaluate((image) => image.closest<HTMLElement>("[data-frame]")!.dataset.frame!);
  const target = page.locator(`[data-frame="${frame}"]`);
  const box = (await target.locator("[data-frame-picture]").boundingBox())!;
  const scale = box.width / 300;

  // The heading, at the top left of the page.
  await page.mouse.click(box.x + 40 * scale, box.y + 36 * scale);
  await page.locator("[data-inspector]").getByText("src/App.tsx:10:7").waitFor();

  await target.frameLocator("iframe").getByText("Redrawn").waitFor();
}, 30_000);

test("a page far from the view is drawn once the view comes to it", async () => {
  const far = page.locator('[data-frame="page-9"]');
  await page.evaluate(() => {
    const frames = JSON.parse(localStorage.getItem("lienzo.frames")!) as { id: string }[];
    const moved = frames.map((frame) =>
      // A path of its own, so that no picture of it is kept.
      frame.id === "page-9" ? { ...frame, path: "/?far", x: 20_000, y: 0 } : frame,
    );
    localStorage.setItem("lienzo.frames", JSON.stringify(moved));
  });
  // The page before the reload can still ask, and its list holds `page=9`.
  const isFirst = (request: Request) =>
    request.url().endsWith("/api/pictures") && !/page=9|\?far/.test(request.postData() ?? "");
  const asked = page.waitForRequest(isFirst);
  // The first list arrives late, when the canvas already wants another.
  await page.route("**/api/pictures", async (route) => {
    if (isFirst(route.request())) await Bun.sleep(2000);
    await route.continue();
  });
  await page.reload();
  await asked;

  await page.keyboard.press("Shift+1");
  await far.locator("[data-frame-picture], iframe").first().waitFor();
}, 30_000);

test("a canvas that posts again before the first answer hears of no failed page", async () => {
  // It never answers, so no page is drawn and none fails while this runs.
  const site = Bun.serve({ port: 0, idleTimeout: 0, fetch: () => new Promise<Response>(() => {}) });
  const heard: FramePicture[] = [];
  const pictures = framePictures(canvas.root, {
    drawn: (_, picture) => heard.push(picture),
    refused: () => {},
  });
  const visitor = {
    who: "guest" as const,
    site: site.url.href,
    signedIn: { cookies: "", storage: {} },
  };
  const views = [{ path: "/", width: 10, height: 10 }];

  const answers = await Promise.all([
    pictures.show("one", visitor, views),
    pictures.show("one", visitor, views),
  ]);

  expect(answers.flat().map(({ version }) => version)).toEqual([null, null]);
  expect(heard).toEqual([]);
  pictures.leave("one");
  await site.stop(true);
});

test("the server draws only pages of the site, and hands out only pictures it drew", async () => {
  const api = new URL("/__lienzo/api/", page.url());
  const ask = (path: string) =>
    fetch(new URL("pictures", api), {
      method: "POST",
      headers: { "content-type": "application/json", origin: api.origin },
      body: JSON.stringify({
        canvas: "none",
        views: [{ path, width: 10, height: 10 }],
        storage: {},
      }),
    });

  expect((await ask("https://example.com/")).status).toBe(400);
  expect((await ask("//example.com/")).status).toBe(400);
  expect((await ask("/")).status).toBe(200);
  expect((await fetch(new URL("frame/..%2F..%2Fnotes", api))).status).toBe(404);
});
