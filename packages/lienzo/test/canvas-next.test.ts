import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, repo, type Canvas } from "./canvas.ts";

let canvas: Canvas;

beforeAll(async () => {
  canvas = await openCanvas("next");
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

// Only Next's server knows which tag of a server component drew a node.
test("a component dragged onto a server component's page is drawn and outlined", async () => {
  const { page, root } = canvas;
  const file = path.join(root, "app/page.tsx");
  const before = await Bun.file(file).text();
  const frame = page.frameLocator("iframe").first();

  await page.getByRole("tab", { name: "Insert" }).click();
  await page.locator("[data-insert] button", { hasText: "app/Card.tsx" }).hover();
  await page.mouse.down();
  const title = (await frame.locator("#title").boundingBox())!;
  await page.mouse.move(title.x + title.width / 2, title.y + title.height - 2, { steps: 5 });
  await page.locator("[data-landing]").getByText("app/page.tsx").waitFor();
  await page.mouse.up();

  const second = frame.locator("#card").nth(1);
  await second.waitFor();
  expect(await Bun.file(file).text()).toBe(before.replace("</h1>\n", "</h1>\n      <Card />\n"));
  await page.locator("[data-selection]", { hasText: /^section / }).waitFor();
  const outline = (await page.locator("[data-selection]").first().boundingBox())!;
  const lower = (await second.boundingBox())!;
  expect(outline.y).toBeLessThan(lower.y);

  await page.getByRole("button", { name: "Undo" }).click();
  await second.waitFor({ state: "detached" });
}, 60_000);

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

const HOUSES = `export default () => (
  <main>
    <h1>Houses</h1>
    <a href="/house/7">Seven</a>
    <a href="/plan.pdf">Plan</a>
    <a href="https://example.com/x">Elsewhere</a>
    <div style={{ height: 2000 }} />
    <footer>The very end</footer>
  </main>
);
`;
const HOUSE = `export default async function House({ params }) {
  return <h1>House {(await params).id}</h1>;
}
`;

test("the project's pages are found by name, and a layer from any page on the canvas", async () => {
  const { page, root } = canvas;
  await Bun.write(path.join(root, "app/houses/page.tsx"), HOUSES);
  await Bun.write(path.join(root, "app/house/[id]/page.tsx"), HOUSE);

  const find = async (words: string, option: string) => {
    await page.keyboard.press("Control+k");
    await page.getByLabel("Find a command, a page or a layer").fill(words);
    await page.getByRole("option", { name: option }).waitFor();
    await page.keyboard.press("Enter");
  };

  // Found from the "/" frame, below what the "/houses" frame shows.
  await find("open /houses", "Open /houses");
  const houses = page.frameLocator('iframe[src="/houses"]');
  await houses.getByText("Houses").waitFor();
  await find("very end", "footer The very end");
  await page.locator("[data-inspector]").getByText("app/houses/page.tsx:8:5").waitFor();
  await page.waitForFunction(() => {
    const frame = document.querySelector<HTMLIFrameElement>('iframe[src="/houses"]');
    return (frame?.contentWindow?.scrollY ?? 0) > 0;
  });

  // The project's files list the first and the last, a link on a page the other.
  await page.getByRole("button", { name: "Add frame" }).click();
  const pages = page.getByRole("listbox", { name: "Pages" }).getByRole("option");
  await pages.getByText("/house/7", { exact: true }).waitFor();
  expect(await pages.allTextContents()).toEqual(["/", "/house/[id]", "/house/7", "/houses"]);
  await page.keyboard.press("Escape");

  // A page with a parameter asks for its value before it opens.
  await find("open house [id]", "Open /house/[id]");
  await page.getByText("A page links to this address.").waitFor();
  expect(await page.getByLabel("Page", { exact: true }).inputValue()).toBe("/house/7");
  await page.keyboard.type("12");
  await page.keyboard.press("Enter");
  await page.frameLocator('iframe[src="/house/12"]').getByText("House 12").waitFor();
}, 60_000);
