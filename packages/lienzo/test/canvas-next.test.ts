import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, repo, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("next");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// `#card` is a client component's element, which Fast Refresh updates in
// place when its file changes, with no client the canvas adds.
test("a class added to a Next client component's element lands in source and in the frame", async () => {
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const inspector = page.locator("[data-inspector]");

  await frame.locator("#card").click();
  await inspector.getByText("app/Card.tsx:9:5").waitFor();

  // The question reaches the canvas through the server Next runs. The spawn
  // is async: under Next, lienzo's canvas server runs in this process.
  const asked = Bun.spawn(["bun", path.join(repo, "src/cli.ts"), "selection.get", "--root", root]);
  expect(JSON.parse(await new Response(asked.stdout).text())).toMatchObject({
    ok: true,
    data: { at: "app/Card.tsx:9:5" },
  });

  const field = inspector.locator("input[name=class]");
  await field.fill("roomy");
  await field.press("Enter");

  await page.waitForFunction(() => {
    const card = document.querySelector("iframe")?.contentDocument?.querySelector("#card");
    return card !== null && card !== undefined && getComputedStyle(card).paddingTop === "32px";
  });
  expect(await Bun.file(path.join(root, "app/Card.tsx")).text()).toContain(
    `<section id="card" className="card roomy">`,
  );
}, 30_000);
