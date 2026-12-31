import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadProject } from "../src/project/project.ts";
import { API } from "../src/protocol.ts";
import { middleware } from "../src/serve/middleware.ts";

async function serve(root: string) {
  const handle = middleware(await loadProject(root), null);
  const server = createServer((request, response) =>
    handle(request, response, () => {
      response.statusCode = 404;
      response.end();
    }),
  );
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API}`;

  const post = (route: string, body: unknown = {}) =>
    fetch(base + route, { method: "POST", body: JSON.stringify(body) }).then(
      (reply) => reply.json() as Promise<{ ok: boolean }>,
    );

  return { base, post, close: () => server.close() };
}

const root = await mkdtemp(path.join(tmpdir(), "lienzo-middleware-"));
const original = `<p className="a">A</p>\n`;
await writeFile(path.join(root, "A.tsx"), original);
const { base, post, close } = await serve(root);

afterAll(async () => {
  close();
  await rm(root, { recursive: true, force: true });
});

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
  expect(await (await fetch(`${base}role`)).json()).toMatchObject({ role: "editor" });
  // Someone on the network is not named after the developer.
  const visitor = await fetch(`${base}role`, { headers: { host: "192.168.1.5:5173" } });
  expect(await visitor.json()).toEqual({ role: "editor" });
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

test("an image added to a note is kept as it came, and its agent sees it", async () => {
  const add = (body: Uint8Array<ArrayBuffer>) => fetch(`${base}image`, { method: "POST", body });
  const png = Uint8Array.from(Buffer.from("\x89PNG\r\n\x1a\nthe rest", "latin1"));
  const page = new TextEncoder().encode("<script>alert(1)</script>");
  expect((await add(page)).status).toBe(415);
  expect((await add(new Uint8Array(5 * 1024 * 1024 + 1))).status).toBe(413);

  const { data } = (await (await add(png)).json()) as { data: { name: string } };
  const served = await fetch(`${base}picture/${data.name}`);
  expect(served.headers.get("content-type")).toBe("image/png");
  expect(Buffer.from(await served.arrayBuffer())).toEqual(Buffer.from(png));

  const note = (images: string[]) => {
    const params = { elements: `[{"at":"A.tsx:1:1"}]`, text: "as in this" };
    return post("run", { name: "note.add", params: { ...params, images: JSON.stringify(images) } });
  };
  expect(await note(["../../A.tsx"])).toMatchObject({ ok: false });
  expect(await note([data.name])).toMatchObject({
    ok: true,
    data: { id: 1, thread: [{ text: "as in this", images: [data.name] }] },
  });

  const taken = await fetch(new URL("../mcp", base), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "note.take", arguments: { id: "1" } },
    }),
  });
  const { result } = (await taken.json()) as { result: { content: unknown[] } };
  expect(result.content.at(-1)).toEqual({
    type: "image",
    mimeType: "image/png",
    data: Buffer.from(png).toString("base64"),
  });
});

test("an image of the project is served, and no other file of it", async () => {
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`;
  await writeFile(path.join(root, "logo.svg"), drawing);
  const asset = (file: string) => fetch(`${base}asset/${encodeURIComponent(file)}`);

  const served = await asset("logo.svg");
  expect(served.headers.get("content-type")).toBe("image/svg+xml");
  // Opened by its address, it runs no script.
  expect(served.headers.get("content-security-policy")).toContain("default-src 'none'");
  expect(await served.text()).toBe(drawing);

  expect((await asset("A.tsx")).status).toBe(404);
  expect((await asset("../logo.svg")).status).toBe(404);
});

test("a file added to a note is a PDF or text, and is served as no page", async () => {
  const add = (called: string, body: BodyInit) =>
    fetch(`${base}file?name=${encodeURIComponent(called)}`, { method: "POST", body });
  const kept = async (called: string, body: BodyInit) => {
    const { data } = (await (await add(called, body)).json()) as { data: { name: string } };
    const served = await fetch(`${base}file/${encodeURIComponent(data.name)}`);

    return { ...data, type: served.headers.get("content-type"), text: await served.text() };
  };

  expect((await add("prices.xlsx", "PK\x03\x04\0\0")).status).toBe(415);
  expect((await add("a.txt", "a".repeat(10 * 1024 * 1024 + 1))).status).toBe(413);

  const page = await kept("../../a page.html", "<script>alert(1)</script>");
  expect(page.name).toMatch(/^file-[0-9a-f]{32}-a-page\.html$/);
  expect(page.type).toBe("text/plain;charset=utf-8");
  expect((await kept("menu", "%PDF-1.7")).name).toEndWith("-menu.pdf");

  // As Excel saves it on Windows in Spanish.
  const csv = await kept("menú.csv", Uint8Array.from(Buffer.from("piña;3", "latin1")));
  expect(csv).toMatchObject({ name: expect.stringMatching(/-menú\.csv$/), text: "piña;3" });

  const note = (files: string[]) => {
    const params = { elements: `[{"at":"A.tsx:1:1"}]`, text: "list these" };
    return post("run", { name: "note.add", params: { ...params, files: JSON.stringify(files) } });
  };
  expect(await note(["../../A.tsx"])).toMatchObject({ ok: false });
  expect(await note(Array(7).fill(csv.name))).toMatchObject({ ok: false });
  expect(await note([csv.name])).toMatchObject({
    ok: true,
    data: { thread: [{ files: [csv.name] }] },
  });
});

test("what lienzo wrote is still its own work after a restart, and undo still reaches it", async () => {
  const repository = await mkdtemp(path.join(tmpdir(), "lienzo-restart-"));
  const git = (...args: string[]) => {
    const author = ["-c", "user.name=lienzo test", "-c", "user.email=test@example.com"];
    const run = Bun.spawnSync(["git", ...author, ...args], { cwd: repository });
    if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  };
  const pad = (served: Awaited<ReturnType<typeof serve>>, name: string) =>
    served.post("run", { name: "class.set", params: { at: "A.tsx:1:1", class: name } });
  const own = { data: [{ file: "A.tsx", foreign: null }] };

  await writeFile(path.join(repository, "A.tsx"), original);
  git("init", "--quiet");
  git("add", ".");
  git("-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "start");

  const first = await serve(repository);
  expect(await pad(first, "p-4")).toMatchObject({ ok: true });
  first.close();

  const second = await serve(repository);
  expect(await second.post("run", { name: "change.list" })).toMatchObject(own);
  expect(await second.post("undo")).toEqual({ ok: true, changed: ["A.tsx"] });
  expect(await readFile(path.join(repository, "A.tsx"), "utf8")).toBe(original);
  second.close();
  await rm(repository, { recursive: true, force: true });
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
