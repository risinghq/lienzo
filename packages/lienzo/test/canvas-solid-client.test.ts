import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { openCanvas, type Canvas } from "./canvas.ts";

let canvas: Canvas;

// A page the browser draws, where `Badge` returns another component and a tag
// inside `Show` is drawn after the ones around it.
async function drawInBrowser(root: string) {
  const manifest = await Bun.file(path.join(root, "package.json")).json();
  await Bun.write(
    path.join(root, "package.json"),
    JSON.stringify({ ...manifest, scripts: { dev: "vite" } }),
  );
  await Bun.write(
    path.join(root, "index.html"),
    `<!doctype html><body><script type="module" src="/src/main.tsx"></script></body>`,
  );
  await Bun.write(
    path.join(root, "src/main.tsx"),
    `import { render } from "@solidjs/web";
import { App } from "./App.tsx";

render(() => <App />, document.body);
`,
  );
  await Bun.write(
    path.join(root, "src/App.tsx"),
    `import { Show } from "solid-js";
import { Badge } from "./Badge.tsx";

export function App() {
  return (
    <main>
      <h1>Fixture</h1>
      <Badge id="first">First</Badge>
      <Show when={true}>
        <Badge id="second">Second</Badge>
      </Show>
    </main>
  );
}
`,
  );
  await Bun.write(
    path.join(root, "src/Badge.tsx"),
    `import type { JSX } from "@solidjs/web";

type Look = { id: string; children?: JSX.Element };

function Base(props: Look & { shade?: "dark" | "light" }) {
  return <b id={props.id} data-shade={props.shade}>{props.children}</b>;
}

export function Badge(props: Look & { tone?: "calm" | "loud" }) {
  return <Base id={props.id} shade={props.tone === "loud" ? "dark" : "light"}>{props.children}</Base>;
}
`,
  );
}

beforeAll(async () => {
  canvas = await openCanvas("solid", drawInBrowser);
}, 60_000);

afterAll(() => canvas?.close(), 20_000);

test("the inspector sets the props of a component Solid drew in the browser", async () => {
  const { page, root } = canvas;
  const frame = page.frameLocator("iframe").first();
  const props = page.locator("[data-component]");

  await frame.locator("#second").click();
  await props
    .locator("option:checked", { hasText: "src/App.tsx:10:9" })
    .waitFor({ state: "attached" });
  await props.locator("select[name=tone]").selectOption("loud");

  await frame.locator("#second[data-shade=dark]").waitFor();
  expect(await frame.locator("#first").getAttribute("data-shade")).toBe("light");
  expect(await Bun.file(path.join(root, "src/App.tsx")).text()).toContain(
    '<Badge id="second" tone="loud">',
  );
}, 60_000);
