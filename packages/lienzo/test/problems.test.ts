import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadProject } from "../src/project/project.ts";
import { API, type Problem, type TraceEntry } from "../src/protocol.ts";
import { hearErrors } from "../src/serve/errors.ts";
import { middleware } from "../src/serve/middleware.ts";

const root = await mkdtemp(path.join(tmpdir(), "lienzo-problems-"));
await writeFile(path.join(root, "A.tsx"), `<p className="a">A</p>\n`);
const handle = middleware(await loadProject(root), null);
const server = createServer((request, response) => handle(request, response, () => response.end()));
await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}${API}`;

afterAll(async () => {
  server.close();
  await rm(root, { recursive: true, force: true });
});

const post = (route: string, body: unknown) =>
  fetch(base + route, { method: "POST", body: JSON.stringify(body) });

const listed = async () => {
  const answer = await post("run", { name: "problem.list", params: {} });

  return ((await answer.json()) as { data: Problem[] }).data;
};

const traced = async () => (await (await fetch(`${base}trace`)).json()) as TraceEntry[];

const onPage = (text: string, frame: string) => ({
  problem: { from: "page", text, where: "/", frame },
});

test("a page's problem is listed until every frame that showed it loads again", async () => {
  await post("seen", [onPage("no rate", "phone"), onPage("no rate", "desktop")]);
  expect(await listed()).toEqual([expect.objectContaining({ text: "no rate", count: 2 })]);

  await post("seen", [{ fresh: "phone" }]);
  expect(await listed()).toHaveLength(1);
  await post("seen", [{ fresh: "desktop" }]);
  expect(await listed()).toEqual([]);
});

test("the trace holds none of the project's text until a person sends a report", async () => {
  await post("seen", [onPage("secret-price is 3", "phone")]);
  await post("run", { name: "text.set", params: { at: "secret/File.tsx:1:1", text: "secret" } });

  const quiet = await traced();
  expect(quiet.map(({ kind }) => kind)).toContain("command");
  expect(JSON.stringify(quiet)).not.toContain("secret");

  await post("problems/report", { words: "The price is wrong" });
  expect((await traced()).at(-1)).toMatchObject({
    kind: "report",
    text: expect.stringMatching(/The price is wrong[^]*secret-price is 3/),
  });
});

test("only what a canvas can see is taken", async () => {
  expect((await post("seen", [{ problem: { from: "elsewhere", text: "x" } }])).status).toBe(400);
  expect((await post("seen", { fresh: "phone" })).status).toBe(400);
});

test("a server's errors are told apart from its other output and from a page's own", async () => {
  const written = [
    `{"message":"Cannot find module x: Error","level":"error"}`,
    `{"message":"[console.error] from a page","level":"error"}`,
    `watching for changes`,
    ``,
  ];
  const told: string[] = [];
  const output = new Blob([written.join("\n")]).stream();
  const { ended } = hearErrors(output, (error) => told.push(error));

  await ended;
  for (const deadline = Date.now() + 10_000; Date.now() < deadline; await Bun.sleep(20)) {
    if (told.length > 0) break;
  }
  expect(told).toEqual(["Cannot find module x: Error"]);
});
