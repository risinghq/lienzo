import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Locator, Page } from "playwright-core";
import { BY_LINK, ROLE, WHO } from "../src/protocol.ts";
import { openCanvas, until, type Canvas } from "./canvas.ts";

let canvas: Canvas;
let ana: Page;
let ben: Page;

beforeAll(async () => {
  canvas = await openCanvas("react");
  ana = canvas.page;
  // Another browser context, so the names they keep are apart.
  const context = await ana
    .context()
    .browser()!
    .newContext({
      viewport: { width: 1100, height: 800 },
      extraHTTPHeaders: { [WHO]: BY_LINK },
    });
  ben = await context.newPage();
  ben.setDefaultTimeout(20_000);
  // The edge answers for the role on a canvas that someone opens by a link.
  await ben.route(`**${ROLE}`, (route) =>
    route.fulfill({ json: { role: "editor", signIn: "/__lz/sign-in" } }),
  );
  await ben.goto(ana.url());
  await ana.getByRole("button", { name: "People, 1 here with you" }).waitFor();
  await ben.getByRole("button", { name: "People, 1 here with you" }).waitFor();
}, 60_000);

afterAll(async () => {
  await canvas?.close();
}, 30_000);

const wide = (page: Page) => page.frameLocator('[data-frame="b"] iframe');

async function middleOf(element: Locator) {
  const { x, y, width, height } = (await element.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
}

test("a pointer shows on the same element of the other screen, at its own zoom", async () => {
  const pointer = ana.locator("[data-person-pointer]");
  // The frame tells the canvas it hears once the canvas asks for the pointer;
  // a pointer that moves before that is never reported. Keep pointing, as a
  // person's pointer does, until the canvas hears.
  await until(async () => {
    await wide(ben).locator("#save").hover();
    return (await pointer.getByText(/^Guest \d$/).count()) > 0;
  });

  const there = await middleOf(wide(ana).locator("#save"));
  await until(async () => {
    const { x, y } = (await pointer.boundingBox())!;
    return Math.abs(x - there.x) < 2 && Math.abs(y - there.y) < 2;
  });
}, 30_000);

test("a person's selection shows, and a guest's own name stays marked until they sign in", async () => {
  await wide(ben).locator("#save").click();
  await ana.locator("[data-person-selection]").waitFor();

  await ben.getByRole("button", { name: "People, 1 here with you" }).click();
  await ben.getByLabel("Your name").fill("Benita");
  await ben.keyboard.press("Enter");

  await ana.getByRole("button", { name: "People, 1 here with you" }).click();
  await ana.getByRole("button", { name: "Go to Benita (guest)" }).waitFor();

  // The login the edge vouches for goes over the name the canvas sends.
  await ben.context().setExtraHTTPHeaders({ [WHO]: "@ben" });
  await ben.keyboard.press("Escape");
  await wide(ben)
    .locator("#save")
    .hover({ position: { x: 2, y: 2 } });
  await ana.getByRole("button", { name: "Go to ben", exact: true }).waitFor();
}, 30_000);

test("a person who leaves is gone from the canvas", async () => {
  await ben.context().close();

  await until(async () => (await ana.locator("[data-person-selection]").count()) === 0);
  expect(await ana.getByRole("button", { name: /^People/ }).count()).toBe(0);
}, 30_000);
