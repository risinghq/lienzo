import { expect, test } from "bun:test";
import path from "node:path";
import { loadProject } from "../src/project/project.ts";
import { dev, serverOf } from "../src/serve/dev.ts";
import { repo } from "./canvas.ts";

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
])("$name is served from $server", ({ script, server }) => {
  expect(serverOf(script)).toBe(server as "config" | "script");
});

test("close() resolves on a server that has already stopped", async () => {
  const running = await dev(await loadProject(path.join(repo, "fixture", "react")), 0);

  await running.close();
  await running.close();
}, 30_000);
