import { afterEach, expect, test } from "bun:test";
import path from "node:path";
import { API } from "../src/protocol.ts";
import { bind, framesShow, openCanvas, phone, sourceBecomes, type Canvas } from "./canvas.ts";

let canvas: Canvas | undefined;

afterEach(async () => {
  await canvas?.close();
  canvas = undefined;
}, 60_000);

// React 18 copies a component's props without the mark lienzo puts on them, and
// Preact keeps nothing on the nodes it draws.
test.each(["react-18", "preact"] as const)(
  "the inspector sets the props of a component %s drew",
  async (fixture) => {
    canvas = await openCanvas(fixture);
    const { page, root } = canvas;
    const badge = page.frameLocator("iframe").first().locator("#new");

    await badge.click();
    const props = page.locator("[data-component]");
    await props.getByText("src/App.tsx:6:7").waitFor();
    await props.locator("select[name=tone]").selectOption("loud");

    await page.frameLocator("iframe").first().locator("#new[data-tone=loud]").waitFor();
    expect(await Bun.file(path.join(root, "src/App.tsx")).text()).toContain(
      '<Badge id="new" tone="loud">',
    );
    expect(await badge.evaluate((node) => node.getAttributeNames().sort())).toEqual([
      "data-lz",
      "data-tone",
      "id",
    ]);
  },
  60_000,
);

// Next's server draws `Row`, so the page holds no React component of it, only
// the stack of the tag that called it. `Chip` is drawn in the browser.
test("the inspector sets the props of components Next's server and browser drew", async () => {
  canvas = await openCanvas("next");
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const props = page.locator("[data-component]");
  const app = (file: string) => path.join(root, "app", file);
  const before = await Bun.file(app("page.tsx")).text();

  await Bun.write(
    app("Row.tsx"),
    `export function Row({ tone = "calm" }: { tone?: "calm" | "loud" }) {
  return <p id="row" data-tone={tone}>Row</p>;
}
`,
  );
  await Bun.write(
    app("Tabs.tsx"),
    `"use client";
function Chip({ kind }: { kind: "a" | "b" }) {
  return <u id="chip" data-kind={kind}>Chip</u>;
}
export function Tabs() {
  return <Chip kind="a" />;
}
`,
  );
  await Bun.write(
    app("page.tsx"),
    `import { Row } from "./Row";\nimport { Tabs } from "./Tabs";\n${before.replace(
      "<Card />",
      "<Card /><Row />\n      <Tabs />",
    )}`,
  );

  await frame.locator("#row").click();
  await props.getByText("app/page.tsx:9:15").waitFor();
  await props.locator("select[name=tone]").selectOption("loud");
  await frame.locator("#row[data-tone=loud]").waitFor();
  expect(await Bun.file(app("page.tsx")).text()).toContain('<Card /><Row tone="loud" />');

  await frame.locator("#chip").click();
  await props.getByText("app/Tabs.tsx:6:10").waitFor();
  await props.locator("select[name=kind]").selectOption("b");
  await frame.locator("#chip[data-kind=b]").waitFor();
}, 60_000);

test("the inspector sets the props of the component that drew an element", async () => {
  canvas = await openCanvas("react");
  bind(canvas);
  const { page, root } = canvas;
  const badges = () => Bun.file(path.join(root, "src/Badges.tsx")).text();
  const before = await badges();
  const toned = before.replace("id={name}>", 'id={name} tone="loud">');
  const props = page.locator("[data-component]");
  const tone = props.locator("select[name=tone]");
  const calm = await phone()
    .locator("#two")
    .evaluate((node) => getComputedStyle(node).color);

  await phone().locator("#two").click();
  await props.getByText("src/Badges.tsx:7:9").waitFor();
  expect(await tone.locator("option").allTextContents()).toEqual([
    "calm (default)",
    "calm",
    "loud",
  ]);
  expect(await props.getByText("computed").count()).toBe(1);

  await tone.selectOption("loud");
  await sourceBecomes(toned, badges);
  await page.waitForFunction((calm) => {
    const frame = document.querySelector("iframe")!.contentDocument!;
    return ["#one", "#two"].every(
      (id) => getComputedStyle(frame.querySelector(id)!).color !== calm,
    );
  }, calm);
  // The mark that leads here stays in React and out of the page.
  const names = await phone()
    .locator("#two")
    .evaluate((node) => node.getAttributeNames().sort());
  expect(names).toEqual(["class", "data-lz", "id"]);

  // Once the first edit is written, every read of the source answers late, so
  // the ones that hold its value land after the click that takes it back.
  const strong = props.locator("input[name=strong]");
  const reads = `**${API}read`;
  const runs = `**${API}run`;
  const read = Promise.withResolvers<void>();
  const taken = Promise.withResolvers<void>();
  const written = Promise.withResolvers<void>();
  let edits = 0;
  await page.route(runs, async (route) => {
    if (++edits === 1) {
      const answer = await route.fetch();
      await page.route(reads, async (late) => {
        const found = await late.fetch();
        await read.promise;
        await late.fulfill({ response: found });
      });
      return route.fulfill({ response: answer });
    }

    taken.resolve();
    await written.promise;
    await route.continue();
  });
  await strong.click();
  await sourceBecomes(toned.replace('"loud">', '"loud" strong>'), badges);
  await phone().locator("#two b").waitFor();
  await strong.click();

  read.resolve();
  await taken.promise;
  expect(await strong.isChecked()).toBe(false);

  written.resolve();
  await sourceBecomes(toned, badges);
  await phone().locator("#two b").waitFor({ state: "detached" });
  await page.unrouteAll({ behavior: "wait" });
  expect(await strong.isChecked()).toBe(false);

  // React skips a memoized component whose props are equal, so this one keeps
  // the mark it had before the edit.
  await tone.selectOption("");
  await sourceBecomes(before, badges);
  await framesShow("#two", "color", calm);
  await tone.selectOption("calm");
  await sourceBecomes(before.replace("id={name}>", 'id={name} tone="calm">'), badges);
  await phone().locator("#memoized").click();
  await props.getByText("src/Badges.tsx:11:7").waitFor();

  await page.getByRole("button", { name: "Undo" }).click();
  await sourceBecomes(before, badges);
  await props.getByText("src/Badges.tsx:11:7").waitFor();
}, 60_000);
