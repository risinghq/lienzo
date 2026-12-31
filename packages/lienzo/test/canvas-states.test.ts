import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, until, type Canvas } from "./canvas.ts";

const APP = `import { useEffect, useState } from "react";

export function App() {
  const [orders, setOrders] = useState<string[]>();
  const [people, setPeople] = useState<string[]>();
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    const fail = (name: string) => setFailed((names) => [...names, name].sort());

    fetch("/orders.json")
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then(({ items }) => setOrders(items))
      .catch(() => fail("orders"));

    const request = new XMLHttpRequest();
    request.open("GET", "/people.json");
    request.onload = () =>
      request.status === 200 ? setPeople(JSON.parse(request.responseText)) : fail("people");
    request.send();
  }, []);

  if (failed.length > 0) return <main>failed: {failed.join(", ")}</main>;
  if (!orders || !people) return <main>loading</main>;

  return <main>{orders.length} orders, {people.length} people</main>;
}
`;

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("react", async (root) => {
    await Bun.write(path.join(root, "src/App.tsx"), APP);
    await Bun.write(path.join(root, "public/orders.json"), '{"items":["Lamp","Desk"]}');
    await Bun.write(path.join(root, "public/people.json"), '["Ana"]');
  });
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

test("opens a page with its data loading, empty and failed, and one undo closes them", async () => {
  const { page } = canvas;
  const frames = page.locator("[data-frame]");
  const before = await frames.count();

  const shows = async (state: string) => {
    const frame = frames.filter({ has: page.locator("[data-frame-name]", { hasText: state }) });

    return frame.locator("iframe").first().contentFrame().locator("main").innerText();
  };

  await page.locator("[data-frame-name]").first().click();
  await page.getByRole("button", { name: "Open every state" }).click();

  await until(async () => (await shows("Empty")) === "0 orders, 0 people");
  await until(async () => (await shows("Error")) === "failed: orders, people");
  expect(await shows("Loading")).toBe("loading");

  await page.keyboard.press("Control+z");
  await until(async () => (await frames.count()) === before);
}, 40_000);
