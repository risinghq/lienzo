import { afterEach, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, until, type Canvas } from "./canvas.ts";

let canvas: Canvas | undefined;

afterEach(async () => {
  await canvas?.close();
  canvas = undefined;
}, 20_000);

const KIT = {
  "package.json": JSON.stringify({
    exports: { "./button": "./button.tsx", "./chart": "./chart.tsx" },
    "web-types": "./web-types.json",
    peerDependencies: { react: "*" },
  }),
  "web-types.json": JSON.stringify({
    contributions: {
      html: {
        attributes: [
          { name: "data-enter", description: "The entrance it plays.", values: [{ name: "rise" }] },
        ],
      },
    },
  }),
  "button.tsx": `export function Button({ variant = "primary", children }: { variant?: "primary" | "ghost"; children?: string }) {
  return <button id="placed" data-variant={variant}>{children}</button>;
}
`,
  "chart.tsx": `import { draw } from "chart-lib";
export const Chart = () => <figure ref={draw} />;
`,
};

async function installKit(root: string) {
  await Bun.write(
    path.join(root, "package.json"),
    JSON.stringify({ type: "module", dependencies: { react: "*", "@acme/kit": "*" } }),
  );
  for (const [file, text] of Object.entries(KIT)) {
    await Bun.write(path.join(root, "node_modules/@acme/kit", file), text);
  }
}

test("a package's component is placed and set, and its effect given to an element", async () => {
  canvas = await openCanvas("react", installKit);
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const app = () => Bun.file(path.join(root, "src/App.tsx")).text();
  const wrote = (text: string) => until(async () => (await app()).includes(text));

  await frame.locator("h1").click();
  await page.locator("[data-added='@acme/kit'] select[name=data-enter]").selectOption("rise");
  await wrote('data-enter="rise"');

  await page.getByRole("tab", { name: "Insert" }).click();
  const kit = page.locator("[data-package='@acme/kit']");
  await kit.getByRole("button", { name: "@acme/kit" }).click();
  await kit.getByText("Install chart-lib first").waitFor();
  await kit.getByRole("button", { name: /^Button/ }).click();

  const placed = frame.locator("#placed");
  await placed.waitFor();
  expect(await placed.textContent()).toBe("Button");
  expect(await app()).toContain('import { Button } from "@acme/kit/button";');

  await page.locator("[data-component] select[name=variant]").selectOption("ghost");
  await frame.locator("#placed[data-variant=ghost]").waitFor();
  await wrote('<Button variant="ghost">Button</Button>');
}, 60_000);
