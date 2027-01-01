// The Changes tab: it shows the edit's diff and commits it into the copy's own
// repository.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import type { Page } from "playwright-core";
import {
  bind,
  clearSelection,
  framesShow,
  git,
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
}, 60_000);
