import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { attend } from "../src/attend/attend.ts";
import { loadProject } from "../src/project/project.ts";
import { API, BASE, GUEST, type NoteData } from "../src/protocol.ts";
import { middleware } from "../src/serve/middleware.ts";

const folder = await mkdtemp(path.join(tmpdir(), "attend-"));
const home = process.env.XDG_STATE_HOME;
process.env.XDG_STATE_HOME = path.join(folder, "state");
afterAll(async () => {
  if (home === undefined) delete process.env.XDG_STATE_HOME;
  else process.env.XDG_STATE_HOME = home;
  await rm(folder, { recursive: true, force: true });
});

// Stands in for the agent: it does what the note's last message says, through
// the same API the MCP server calls, and logs each start.
const AGENT = `
const prompt = await Bun.stdin.text();
const { id, thread } = JSON.parse(prompt.slice(prompt.indexOf("\\n{"), prompt.lastIndexOf("\\n}") + 2));
const order = thread.at(-1).text;
require("node:fs").appendFileSync("runs.log", id + " " + order + "\\n");
const resolve = () => fetch(process.argv[2] + "run", {
  method: "POST",
  headers: { "x-lienzo-actor": "agent", "x-lienzo-agent": "fake" },
  body: JSON.stringify({ name: "note.resolve", params: { id: String(id) } }),
});
if (order === "do it") await resolve();
if (order === "ask") console.log("Which blue?");
if (order === "fail") { console.error("no quota"); process.exit(3); }
if (order === "hang") await Bun.sleep(60_000);
`;

let root: string;
let server: Server;
let origin: string;
let stop: AbortController;
let attending: Promise<void> | undefined;

beforeEach(async () => {
  root = await mkdtemp(path.join(folder, "project-"));
  await writeFile(path.join(root, "A.tsx"), `<p className="a">A</p>\n`);
  await writeFile(path.join(folder, "agent.ts"), AGENT);
  const handle = middleware(await loadProject(root), null);
  server = createServer((request, response) => handle(request, response, () => response.end()));
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  stop = new AbortController();
});

afterEach(async () => {
  stop.abort();
  await attending;
  attending = undefined;
  server.closeAllConnections();
  server.close();
});

function start() {
  attending = attend({
    canvas: origin + BASE,
    root,
    name: "fake",
    command: [process.execPath, path.join(folder, "agent.ts"), origin + API],
    tell: () => {},
    signal: stop.signal,
  });
}

async function call(name: string, params: Record<string, string>, headers = {}) {
  const reply = await fetch(`${origin}${API}run`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name, params }),
  });
  const result = (await reply.json()) as { ok: true; data: NoteData };
  expect(result.ok).toBe(true);

  return result.data;
}

const add = (text: string, headers = {}) =>
  call("note.add", { elements: `[{"at":"A.tsx:1:1"}]`, text }, headers);

async function noteWhen(id: number, holds: (note: NoteData) => boolean): Promise<NoteData> {
  for (;;) {
    const notes = (await call("note.list", { resolved: "true" })) as unknown as NoteData[];
    const note = notes.find((one) => one.id === id)!;
    if (holds(note)) return note;
    await Bun.sleep(20);
  }
}

const runs = async () =>
  (await readFile(path.join(root, "runs.log"), "utf8").catch(() => "")).split("\n").slice(0, -1);
const answered = ({ thread }: NoteData) => thread.at(-1)!.by === "agent";

test("each note starts the agent once, those left before it listened too", async () => {
  const first = await add("do it");
  start();
  await noteWhen(first.id, ({ state }) => state === "resolved");
  const second = await add("do it");
  await noteWhen(second.id, ({ state }) => state === "resolved");

  expect(await runs()).toEqual([`${first.id} do it`, `${second.id} do it`]);
});

test("an agent that stops without an answer leaves its last words, and a reply starts it again", async () => {
  start();
  const { id } = await add("ask");
  expect((await noteWhen(id, answered)).thread.at(-1)).toMatchObject({ text: "Which blue?" });

  await call("note.reply", { id: `${id}`, text: "fail" });
  const failed = await noteWhen(id, (note) => note.thread.length === 4 && answered(note));
  expect(failed.thread.at(-1)!.text).toBe("I stopped with an error (exit code 3).\nno quota");
  expect(failed.state).toBe("taken");
});

test("a reply during a run stops it, and the next run reads the reply", async () => {
  start();
  const { id } = await add("hang");
  while ((await runs()).length === 0) await Bun.sleep(20);
  await call("note.reply", { id: `${id}`, text: "do it" });
  await noteWhen(id, ({ state }) => state === "resolved");

  expect(await runs()).toEqual([`${id} hang`, `${id} do it`]);
});

test("a guest's note starts nothing until the developer replies", async () => {
  start();
  const guests = await add("do it", { [GUEST]: "1" });
  const own = await add("do it");
  await noteWhen(own.id, ({ state }) => state === "resolved");
  expect(await runs()).toEqual([`${own.id} do it`]);

  await call("note.reply", { id: `${guests.id}`, text: "more" }, { [GUEST]: "1" });
  await call("note.reply", { id: `${guests.id}`, text: "do it" });
  await noteWhen(guests.id, ({ state }) => state === "resolved");
  expect(await runs()).toEqual([`${own.id} do it`, `${guests.id} do it`]);
});

test("a note whose run ended with the dev server says so", async () => {
  const { id } = await add("do it");
  await call("note.take", { id: `${id}` }, { "x-lienzo-actor": "agent", "x-lienzo-agent": "fake" });
  start();

  expect((await noteWhen(id, answered)).thread.at(-1)!.text).toContain("I was stopped");
  expect(await runs()).toEqual([]);
});
