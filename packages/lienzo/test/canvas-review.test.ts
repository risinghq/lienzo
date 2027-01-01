// The design review: the Problems tab measures the page being worked on and
// lists what it gets almost right, Fix writes the style that makes it agree,
// and frame.review reads the same list for an agent.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Page } from "playwright-core";
import {
  bind,
  cli,
  openCanvas,
  phone,
  save,
  source,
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

afterEach(() => {
  expect(tree()).toEqual({ head: start, status: "" });
});

test("the design review lists a control a little taller than the one beside it, and Fix writes its height", async () => {
  const before = await source();
  const row = `      <div className="flex items-start gap-2">
        <button className="rounded bg-slate-900 p-2 text-white">Save</button>
        <button className="rounded bg-slate-900 p-2 pt-3 text-white">Send</button>
      </div>\n`;

  const uneven = before.replace('      <p id="plain">', `${row}      <p id="plain">`);

  try {
    await save(path.join(root, "src/App.tsx"), uneven);
    await until(async () => (await phone().locator("button").getByText("Send").count()) === 1);

    await page.getByRole("tab", { name: /^Problems/ }).click();
    const finding = page.locator('[data-finding="height"]');
    await finding.getByText("Controls of two heights").waitFor();

    // An agent is read the same list, naming the frame it measures.
    const measured = cli("frame.review", "--frame", "a") as {
      data: { rule: string; fix?: { property: string; value: string } }[];
    };
    expect(measured.data.map(({ rule }) => rule)).toContain("height");

    await finding.getByRole("button", { name: "Fix" }).click();
    await until(async () => (await source()) !== uneven);
    await finding.waitFor({ state: "detached" });
  } finally {
    await save(path.join(root, "src/App.tsx"), before);
    await until(async () => (await phone().locator("button").getByText("Send").count()) === 0);
  }
}, 60_000);
