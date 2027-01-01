// A page zoomed far out stays drawn but holds still: its animations pause and
// its loop slows until it is looked at again.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Page } from "playwright-core";
import { bind, openCanvas, phone, type Canvas } from "./canvas.ts";

let canvas: Canvas;
let page: Page;

// The widget a page would have: a loop of its own, an endless animation, and
// one the person has paused.
type Moving = { ticks: number; endless: Animation; paused: Animation; end: () => void };

beforeAll(async () => {
  canvas = await openCanvas("react");
  page = canvas.page;
  bind(canvas);
}, 60_000);

afterAll(() => canvas?.close(), 60_000);

test("a page zoomed out below 25% stays drawn and holds still, and moves again after", async () => {
  const moving = await phone()
    .locator("body")
    .evaluateHandle((body): Moving => {
      const spin = () =>
        body.animate([{ outlineOffset: "0px" }, { outlineOffset: "1px" }], {
          duration: 500,
          iterations: Infinity,
        });
      const state = { ticks: 0, endless: spin(), paused: spin(), end: () => {} };
      state.paused.pause();

      let next = requestAnimationFrame(function tick() {
        state.ticks++;
        next = requestAnimationFrame(tick);
      });
      state.end = () => {
        cancelAnimationFrame(next);
        state.endless.cancel();
        state.paused.cancel();
      };

      return state;
    });
  const ticksIn = (ms: number) =>
    moving.evaluate(async (state, ms) => {
      const before = state.ticks;
      await new Promise((done) => setTimeout(done, ms));
      return state.ticks - before;
    }, ms);
  const plays = () =>
    moving.evaluate(({ endless, paused }) => [endless.playState, paused.playState]);
  const becomes = async (expected: string) => {
    for (const deadline = Date.now() + 6000; Date.now() < deadline; await Bun.sleep(50)) {
      if ((await plays())[0] === expected) return;
    }
    throw new Error(`the endless animation never became ${expected}`);
  };

  try {
    expect(await ticksIn(500)).toBeGreaterThan(10);

    await page.mouse.move(700, 880);
    await page.keyboard.down("Control");
    for (let turn = 0; turn < 6; turn++) await page.mouse.wheel(0, 120);
    await page.keyboard.up("Control");
    await becomes("paused");

    const slow = await ticksIn(2200);
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(5);
    const iframe = page.locator("iframe").first();
    expect(await iframe.evaluate((node) => getComputedStyle(node).contentVisibility)).toBe(
      "visible",
    );

    await page.getByRole("button", { name: /^Fit to window/ }).click();
    await becomes("running");
    expect(await plays()).toEqual(["running", "paused"]);
    expect(await ticksIn(500)).toBeGreaterThan(10);
  } finally {
    await page.getByRole("button", { name: /^Fit to window/ }).click();
    await moving.evaluate((state) => state.end());
  }
}, 60_000);
