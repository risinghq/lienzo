import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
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

test("a page of another site cannot run a command", async () => {
  const from = (headers: Record<string, string>) =>
    fetch(`${base}run`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "element.get", params: { at: "A.tsx:1:1" } }),
    }).then(({ status }) => status);

  expect(await from({ "sec-fetch-site": "cross-site" })).toBe(403);
  expect(await from({ "sec-fetch-site": "same-site" })).toBe(403);
  expect(await from({ origin: "http://evil.test" })).toBe(403);
  expect(await from({ origin: new URL(base).origin })).toBe(200);
  expect(await from({ "sec-fetch-site": "same-origin", origin: "https://a.rising.sh" })).toBe(200);
});

test("a dev server reached directly lets the canvas edit, without asking the project", async () => {
  expect(await (await fetch(`${base}role`)).json()).toEqual({ role: "editor" });
});

test("a body that is not a command answers why", async () => {
  const send = async (route: string, body: string) => {
    const reply = await fetch(base + route, { method: "POST", body });
    return { status: reply.status, text: await reply.text() };
  };

  expect(await send("run", "{")).toEqual({ status: 400, text: "the body is not JSON" });
  expect(await send("answer", "null")).toEqual({ status: 400, text: "the body is not an object" });
  expect(await send("read", "{")).toEqual({ status: 400, text: "the body is not JSON" });
});

test("undo of a created file removes it, and redo writes it again", async () => {
  await writeFile(path.join(root, "package.json"), `{"dependencies":{"next":"16.0.0"}}`);
  await mkdir(path.join(root, "app"));
  // A handle keeps the size it first read, so each look opens a new one.
  const file = () => Bun.file(path.join(root, "app/pricing/page.tsx"));
  const create = { name: "page.create", params: { route: "/pricing" } };

  expect(await post("run", create)).toMatchObject({ ok: true });
  const code = await file().text();

  expect(await post("undo")).toMatchObject({ ok: true });
  expect(await file().exists()).toBe(false);
  expect(await post("redo")).toMatchObject({ ok: true });
  expect(await file().text()).toBe(code);

  // The same inside a transaction, whose calls are staged first.
  await post("undo");
  const calls = JSON.stringify([create]);
  expect(await post("run", { name: "transaction", params: { calls } })).toMatchObject({ ok: true });
  expect(await file().text()).toBe(code);
  await post("undo");
  expect(await file().exists()).toBe(false);
});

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

test("a list of reads answers each in its place, and refuses an edit without running it", async () => {
  const params = { at: "A.tsx:1:1", class: "p-4" };
  const answers = await post("read", [
    { name: "element.get", params },
    { name: "class.set", params },
    { name: "transaction", params: { calls: JSON.stringify([{ name: "class.set", params }]) } },
    { name: "change.commit", params: { message: "m" } },
    { name: "token.list" },
  ]);

  expect(answers).toMatchObject([
    { ok: true, data: { tag: "p" } },
    { ok: false },
    { ok: false },
    { ok: false },
    { ok: true, data: [] },
  ]);
  expect(await readFile(path.join(root, "A.tsx"), "utf8")).toBe(original);
});

test("a character split between two chunks of a request arrives whole", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify([{ name: "é", params: {} }]));
  const middle = bytes.indexOf(0xc3) + 1;
  const { hostname, port, pathname } = new URL(`${base}read`);

  const reply = await new Promise<string>((resolve, reject) => {
    const sent = request({ hostname, port, path: pathname, method: "POST" }, async (response) => {
      let text = "";
      response.setEncoding("utf8");
      for await (const chunk of response) text += chunk;
      resolve(text);
    });
    sent.on("error", reject);
    sent.write(bytes.slice(0, middle));
    setTimeout(() => sent.end(bytes.slice(middle)), 50);
  });

  expect(reply).toContain("é");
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
