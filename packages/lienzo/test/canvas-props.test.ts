import { afterEach, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas | undefined;

afterEach(async () => {
  await canvas?.close();
  canvas = undefined;
}, 20_000);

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
