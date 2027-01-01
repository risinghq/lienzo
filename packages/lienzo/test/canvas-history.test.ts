// The history a person sees: its steps, their pictures and the way back.
import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { BY_LINK, GUEST, WHO, type StepData } from "../src/protocol.ts";
import { idAt, openCanvas, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("react");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

const api = (route: string) => new URL(`/__lienzo/api/${route}`, canvas.page.url());

async function run(name: string, params: Record<string, string>, headers = {}) {
  const response = await fetch(api("run"), {
    method: "POST",
    headers: { "content-type": "application/json", origin: api("").origin, ...headers },
    body: JSON.stringify({ name, params }),
  });

  return (await response.json()) as { data: StepData[] };
}

const source = () => Bun.file(path.join(canvas.root, "src/App.tsx")).text();

async function writeHeading(text: string) {
  const line = (await source()).split("\n").findIndex((one) => one.includes("<h1")) + 1;
  await run("text.set", { at: idAt(canvas, "src/App.tsx", line), text });
}

test("a step shows the page as it was, and a return puts its files back", async () => {
  const { page } = canvas;
  await writeHeading("First");
  await until(async () => (await run("history.list", {})).data[0]?.picture !== undefined);
  await writeHeading("Second");

  await page.getByRole("tab", { name: "History" }).click();
  const steps = page.locator("[data-step] > button");
  await steps.nth(1).click();
  const past = page.locator("[data-frame-past] img");
  await until(() => past.evaluate((image) => (image as HTMLImageElement).naturalWidth > 0));

  // Up is the last step, which the page itself shows.
  await page.keyboard.press("ArrowUp");
  await past.waitFor({ state: "detached" });
  await page.keyboard.press("ArrowDown");
  await past.waitFor();
  await page.keyboard.press("Escape");
  await past.waitFor({ state: "detached" });
  await page.keyboard.press("Enter");

  await page.getByRole("button", { name: "Return here" }).click();
  await page.frameLocator("iframe").first().getByRole("heading", { name: "First" }).waitFor();
  expect(await source()).toContain(">First</h1>");
  await until(async () => (await steps.count()) === 3);

  // Focus is on the step, so the keys go on from there.
  expect(await steps.nth(2).evaluate((step) => step === document.activeElement)).toBe(true);
}, 60_000);

test("a named point is found again, and drawn beside now", async () => {
  const { page } = canvas;
  await writeHeading("Third");
  const steps = page.locator("[data-step] > button");
  await until(async () => (await steps.count()) === 4);
  // The first step is the one with a picture.
  await steps.last().click();
  await page.getByLabel("Name of this point").fill("Before the header");
  await page.keyboard.press("Tab");

  await page.getByLabel("Only named points").check();
  await until(async () => (await steps.count()) === 1);
  expect(await steps.first().innerText()).toContain("Before the header");

  await page.getByRole("button", { name: "Since then" }).click();
  await page.locator("[data-step-details]").getByText("First</h1>").waitFor();
  const line = page.getByRole("slider", { name: "Page as it was, against now" });
  await line.press("ArrowRight");
  expect(await line.getAttribute("aria-valuenow")).toBe("55");

  await page.getByRole("button", { name: "Back to now" }).click();
  await line.waitFor({ state: "detached" });
}, 60_000);

test("a guest gets no picture drawn for the developer", async () => {
  const { data } = await run("history.list", {});
  const { id } = data.find(({ picture }) => picture)!;

  expect((await fetch(api(`step/${id}`))).status).toBe(200);
  for (const headers of [{ [GUEST]: "1" }, { [WHO]: BY_LINK }]) {
    expect((await fetch(api(`step/${id}`), { headers })).status).toBe(404);
    const seen = await run("history.list", {}, headers);
    expect(seen.data.every(({ picture }) => !picture)).toBe(true);
  }
});
