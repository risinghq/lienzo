import { afterAll, beforeAll, expect, test } from "bun:test";
import path from "node:path";
import type { Browser, Page } from "playwright-core";
import { launch } from "../src/capture/capture.ts";
import { MirrorHost } from "../src/mirror/host.ts";
import { MIRROR_PATH } from "../src/mirror/transport.ts";
import { loadProject } from "../src/project/project.ts";
import { BASE } from "../src/protocol.ts";
import { dev, type Running } from "../src/serve/dev.ts";
import { repo } from "./canvas.ts";

// The edge's part of a shared canvas: it says the visitor only views, and
// carries each frame's mirror to them.
function edgeOf(site: string) {
  const sockets = new Map<string, Bun.ServerWebSocket<string>>();
  const host = new MirrorHost({
    site,
    send: (delivery) => void sockets.get(delivery.frame)?.send(JSON.stringify(delivery)),
  });
  const server = Bun.serve<string>({
    port: 0,
    // An event stream can be silent for long.
    idleTimeout: 0,
    fetch(request, serving) {
      const { pathname, search, searchParams } = new URL(request.url);
      if (pathname === "/__lienzo/api/role") return Response.json({ role: "viewer" });
      if (pathname === MIRROR_PATH) {
        serving.upgrade(request, { data: searchParams.get("frame")! });
        return undefined;
      }

      const { method, body } = request;
      return fetch(new URL(pathname + search, site), { method, body });
    },
    websocket: {
      open(socket) {
        sockets.set(socket.data, socket);
        host.order({ watch: socket.data });
      },
      message() {},
    },
  });

  return {
    canvas: new URL(BASE, server.url).href,
    async close() {
      await host.close();
      await server.stop(true);
    },
  };
}

let running: Running;
let edge: ReturnType<typeof edgeOf>;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  running = await dev(await loadProject(path.join(repo, "fixture", "react")), 0);
  edge = edgeOf(running.site);
  browser = await launch();
  page = await browser.newPage();
  await page.goto(edge.canvas);
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await edge?.close();
  await running?.close();
});

test("a viewer's Layers lists the elements of the mirrored page", async () => {
  await page.frameLocator("iframe").first().locator("[data-lz]").first().waitFor();
  const layers = page.getByRole("tree", { name: "Layers" });

  await layers.waitFor({ timeout: 10_000 });
  expect(await layers.getByRole("treeitem").count()).toBeGreaterThan(3);
}, 30_000);

test("an editor and a viewer see where the other points", async () => {
  const editor = await browser.newPage();
  await editor.goto(running.canvas);
  const save = (of: Page) => of.frameLocator("iframe").first().locator("#save");
  const pointer = (of: Page) => of.locator("[data-person-pointer]").getByText("Person");

  for (const one of [editor, page]) await one.getByRole("button", { name: /^People/ }).waitFor();
  await save(page).hover();
  await pointer(editor).waitFor();
  await save(editor).hover();
  await pointer(page).waitFor();

  await editor.close();
}, 30_000);
