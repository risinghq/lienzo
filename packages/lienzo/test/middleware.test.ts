import { afterAll, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Project } from "../src/project/project.ts";
import { API } from "../src/protocol.ts";
import { middleware } from "../src/serve/middleware.ts";

const root = await mkdtemp(path.join(tmpdir(), "lienzo-middleware-"));
const original = `<p className="a">A</p>\n`;
await writeFile(path.join(root, "A.tsx"), original);

const project: Project = { root, name: "site", classAttribute: "className", tailwind: false };
const handle = middleware(project, null);
const server = createServer((request, response) =>
  handle(request, response, () => {
    response.statusCode = 404;
    response.end();
  }),
);
await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API}`;

afterAll(async () => {
  server.close();
  await rm(root, { recursive: true, force: true });
});

const post = (route: string, body: unknown = {}) =>
  fetch(base + route, { method: "POST", body: JSON.stringify(body) }).then(
    (reply) => reply.json() as Promise<{ ok: boolean }>,
  );
const classSet = (name: string) =>
  post("run", { name: "class.set", params: { at: "A.tsx:1:1", class: name } });

test("edits and undos sent at once apply one after another", async () => {
  const edits = await Promise.all([classSet("p-4"), classSet("m-2")]);
  expect(edits.map((edit) => edit.ok)).toEqual([true, true]);
  expect(await readFile(path.join(root, "A.tsx"), "utf8")).toMatch(
    /className="a (p-4 m-2|m-2 p-4)"/,
  );

  const undos = await Promise.all([post("undo"), post("undo")]);
  expect(undos).toEqual([
    { ok: true, changed: ["A.tsx"] },
    { ok: true, changed: ["A.tsx"] },
  ]);
  expect(await readFile(path.join(root, "A.tsx"), "utf8")).toBe(original);
});

test("an agent's edit through --canvas joins the canvas's undo history", async () => {
  const cli = path.resolve(import.meta.dir, "../src/cli.ts");
  const edit = Bun.spawn(
    ["bun", cli, "class.set", "--canvas", base, "--at", "A.tsx:1:1", "--class", "agent"],
    { cwd: tmpdir(), stdout: "pipe", stderr: "pipe" },
  );

  expect(JSON.parse(await new Response(edit.stdout).text())).toEqual({
    ok: true,
    changed: ["A.tsx"],
  });
  expect(await edit.exited).toBe(0);
  expect(await readFile(path.join(root, "A.tsx"), "utf8")).toContain("a agent");

  expect(await post("undo")).toEqual({ ok: true, changed: ["A.tsx"] });
  expect(await readFile(path.join(root, "A.tsx"), "utf8")).toBe(original);
});
