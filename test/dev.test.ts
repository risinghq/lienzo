import { afterAll, expect, test } from "bun:test";
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { loadProject } from "../src/project/project.ts";
import { dev, serverOf, type Running } from "../src/serve/dev.ts";
import { uncached } from "../src/serve/uncached.ts";
import { repo } from "./canvas.ts";

const nuxt = { nuxt: "4.0.0" };

test.each([
  { name: "no dev script", script: undefined, server: "config" },
  { name: "Vite's CLI", script: "vite", server: "config" },
  { name: "Vite's dev command", script: "vite dev", server: "config" },
  { name: "Vite's serve command with options", script: "vite serve --port 3000", server: "config" },
  { name: "Vite's dev command with a flag", script: "  vite dev --host ", server: "config" },
  { name: "a script that renders its own pages", script: "bun server.ts", server: "script" },
  { name: "another Vite command", script: "vite build", server: "script" },
  { name: "Vite's CLI and another command", script: "vite dev && bun watch.ts", server: "script" },
  { name: "Vite on another root", script: "vite site", server: "script" },
  { name: "a Nuxt project with no dev script", script: undefined, needs: nuxt, server: "nuxt" },
  { name: "Nuxt's own dev command", script: "nuxt dev", needs: nuxt, server: "nuxt" },
  {
    name: "nuxi's dev command with a flag",
    script: "nuxi dev --host",
    needs: nuxt,
    server: "nuxt",
  },
  { name: "Nuxt on another root", script: "nuxi dev apps/site", needs: nuxt, server: "script" },
  { name: "Nuxt's build command", script: "nuxt build", needs: nuxt, server: "script" },
  {
    name: "a Nuxt project's own server script",
    script: "bun server.ts",
    needs: nuxt,
    server: "script",
  },
])("$name is served from $server", ({ script, needs, server }) => {
  expect(serverOf(script, needs)).toBe(server);
});

test("lienzo's Nuxt module drops the cache rules and keeps the others", () => {
  const rules = {
    "/": { swr: 300 },
    "/cursos/**": { isr: true, headers: { "x-a": "1" } },
    "/pedido/**": { cache: false, ssr: false },
  };

  expect(uncached(rules)).toEqual({
    "/": {},
    "/cursos/**": { headers: { "x-a": "1" } },
    "/pedido/**": { ssr: false },
  });
});

test("close() resolves on a server that has already stopped", async () => {
  const running = await dev(await loadProject(path.join(repo, "fixture", "react")), 0);

  await running.close();
  await running.close();
}, 30_000);

const copies: (() => Promise<void>)[] = [];

// `dev` serves a copy of a fixture, so its generated files stay out of the
// fixture itself.
async function serveFixture(
  fixture: string,
  wait?: number,
  files: Record<string, string> = {},
): Promise<Running> {
  const root = path.join(repo, ".tmp", `dev-${fixture}-${process.pid}-${copies.length}`);
  await mkdir(root, { recursive: true });
  const source = path.join(repo, "fixture", fixture);
  if (await Bun.file(path.join(source, "package.json")).exists()) {
    await cp(source, root, { recursive: true });
  }
  for (const [name, content] of Object.entries(files)) {
    await Bun.write(path.join(root, name), content);
  }
  copies.push(() => rm(root, { recursive: true, force: true }));

  return dev(await loadProject(root), 0, wait);
}

afterAll(async () => {
  for (const clean of copies) await clean();
});

test("a Nuxt project's pages carry data-lz", async () => {
  const running = await serveFixture("nuxt");

  try {
    const page = await (await fetch(running.site)).text();
    expect(page).toContain('data-lz="app/app.vue:');
  } finally {
    await running.close();
  }
}, 120_000);

test("a dev script that serves no server lienzo can reach fails in the bound", async () => {
  const running = serveFixture("plain", 3_000, {
    "package.json": JSON.stringify({
      name: "fixture-plain",
      scripts: { dev: "bun server.ts" },
    }),
    "server.ts": `Bun.serve({ port: 0, fetch: () => new Response("hi") });\n`,
  });

  await expect(running).rejects.toThrow("no server serving /__lienzo/ listened within 3s");
}, 30_000);

test("a dev script that ends fails before the bound", async () => {
  const running = serveFixture("plain", 30_000, {
    "package.json": JSON.stringify({
      name: "fixture-plain",
      scripts: { dev: "bun -e 'process.exit(0)'" },
    }),
  });

  await expect(running).rejects.toThrow("the dev server exited with code 0");
}, 30_000);
