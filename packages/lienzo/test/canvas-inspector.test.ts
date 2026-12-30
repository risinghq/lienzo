import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { designOf } from "../src/project/design.ts";
import { openCanvas, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;

// Tailwind builds its index as the canvas opens. The first edit waits for it,
// which on a busy machine takes longer than a test waits for an edit.
beforeAll(async () => {
  canvas = await openCanvas("react");
  const design = await designOf(canvas.project, "src/App.tsx");
  await design!.canonical("[padding:0px]");
}, 60_000);

afterAll(() => canvas.close(), 20_000);

const panel = () => canvas.page.locator("[data-inspector]");
const phone = () => canvas.page.frameLocator("iframe").first();
const press = (name: string) => panel().getByRole("button", { name, exact: true }).click();

async function select(id: string, line: number) {
  await phone().locator(id).click();
  await panel().getByText(`src/App.tsx:${line}:7`).waitFor();
}

async function type(name: string, value: string) {
  await panel().locator(`input[name="${name}"]`).fill(value);
  await canvas.page.keyboard.press("Enter");
}

async function classesOf(id: string): Promise<string> {
  const source = await Bun.file(path.join(canvas.root, "src/App.tsx")).text();

  return new RegExp(`id="${id}"[^>]*?className="([^"]*)"`).exec(source)?.[1] ?? "";
}

// The page shows it too, so the next step starts from there.
async function classesBecome(expected: string) {
  await until(async () => (await classesOf("save")) === expected).catch(() => {});
  expect(await classesOf("save")).toBe(expected);
  await phone()
    .locator("#save")
    .and(phone().locator(`[class="${expected}"]`))
    .waitFor();
}

const REST = "rounded bg-slate-900 p-2 text-white md:p-3";

test("a property the panel hides is added from its menu and typed over at once", async () => {
  await select("#save", 11);

  await press("Add to Size");
  await canvas.page.getByRole("menuitem", { name: "Max width" }).click();
  await canvas.page.keyboard.type("320");
  await canvas.page.keyboard.press("Enter");
  await classesBecome(`${REST} max-w-80`);

  await type("style-max-width", "");
  await classesBecome(REST);
}, 30_000);

test("shadows are added, edited one by one and removed, beside the border", async () => {
  await select("#save", 11);

  await press("Add border");
  await classesBecome(`${REST} border border-[#d4d4d4]`);
  await press("Remove the border");
  await classesBecome(REST);

  await press("Add shadow");
  await classesBecome(`${REST} shadow-[0px_4px_12px_rgb(0_0_0/15%)]`);
  await type("shadow-1-y", "10");
  await classesBecome(`${REST} shadow-[0px_10px_12px_rgb(0_0_0/15%)]`);
  await press("Add shadow");
  await classesBecome(`${REST} shadow-[0px_10px_12px_rgb(0_0_0/15%),0px_4px_12px_rgb(0_0_0/15%)]`);
  await press("Remove shadow 1");
  await classesBecome(`${REST} shadow-[0px_4px_12px_rgb(0_0_0/15%)]`);
  await press("Remove shadow 1");
  await classesBecome(REST);
}, 30_000);

test("pressing a chosen text style again takes it away", async () => {
  await select("#save", 11);

  await press("Italic");
  await classesBecome(`${REST} italic`);
  await press("Italic");
  await classesBecome(REST);
}, 30_000);

test("a border in a stylesheet rule states its style, and leaves nothing behind", async () => {
  const sheet = () => Bun.file(path.join(canvas.root, "src/card.module.css")).text();
  const before = await sheet();
  await phone().locator("#module").click();
  await panel().getByRole("button", { name: "Add border" }).waitFor();

  await press("Add border");
  await until(async () => (await sheet()).includes("border-style: solid;"));
  await press("Remove the border");
  await until(async () => (await sheet()) === before);
}, 30_000);
