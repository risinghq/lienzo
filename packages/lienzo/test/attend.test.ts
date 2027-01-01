import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { attend } from "../src/attend/attend.ts";
import { runner, type Runner } from "../src/attend/runner.ts";
import { loadProject } from "../src/project/project.ts";
import {
  AGENTS_WORKING,
  API,
  BASE,
  BY_LINK,
  GUEST,
  WHO,
  type AgentWork,
  type ChangeData,
  type NoteData,
  type Result,
} from "../src/protocol.ts";
import { agentHeaders } from "../src/client/agent.ts";
import { middleware } from "../src/serve/middleware.ts";

const folder = await mkdtemp(path.join(tmpdir(), "attend-"));
afterAll(() => rm(folder, { recursive: true, force: true }));

// Stands in for the agent: it does what the note's last message says, through
// the same API the MCP server calls, and logs each start.
const AGENT = `
import { agent, methods, ndJsonStream, RequestError } from "${import.meta.resolve("@agentclientprotocol/sdk")}";
const output = new WritableStream({ write: (chunk) => void process.stdout.write(chunk) });

async function answer({ params, client }) {
const prompt = params.prompt[0].text;
const say = (text) => client.notify(methods.client.session.update, {
  sessionId: params.sessionId,
  update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
});
const { id, thread } = JSON.parse(prompt.slice(prompt.indexOf("\\n{"), prompt.lastIndexOf("\\n}") + 2));
const order = thread.at(-1).text;
require("node:fs").appendFileSync("runs.log", id + " " + order + "\\n");
const resolve = () => fetch(process.argv[2] + "run", {
  method: "POST",
  headers: { "x-lienzo-actor": "agent", "x-lienzo-agent": "fake" },
  body: JSON.stringify({ name: "note.resolve", params: { id: String(id) } }),
});
if (order === "do it") await resolve();
if (order === "talk on") {
  await resolve();
  await Bun.sleep(60_000);
}
if (order === "ask") {
  await say("Let me look.");
  await client.notify(methods.client.session.update, {
    sessionId: params.sessionId,
    update: { sessionUpdate: "tool_call", toolCallId: "1", title: "Read A.tsx" },
  });
  await say("Which ");
  await say("blue?");
}
if (order.startsWith("{")) {
  const { announced, asked } = JSON.parse(order);
  const update = { sessionUpdate: "tool_call", toolCallId: "1", title: "A call", ...announced };
  await client.notify(methods.client.session.update, { sessionId: params.sessionId, update });
  const { outcome } = await client.request(methods.client.session.requestPermission, {
    sessionId: params.sessionId,
    toolCall: { toolCallId: "1", ...asked },
    options: ["allow_always", "allow_once", "reject_once"].map((kind) => ({ optionId: kind, name: kind, kind })),
  });
  await say(outcome.optionId);
}
if (order === "look") {
  await say(params.prompt.slice(1).map(({ mimeType, text }) => mimeType ?? text).concat(opened).join(" "));
}
if (order === "refuse") throw new RequestError(-32000, "out of quota");
if (order === "fail") { console.error("no quota"); process.exit(3); }
if (order === "hang") {
  await client.notify(methods.client.session.update, {
    sessionId: params.sessionId,
    update: { sessionUpdate: "tool_call", toolCallId: "1", title: "Patch", kind: "edit", locations: [{ path: "src/A.tsx" }] },
  });
  await Bun.sleep(60_000);
}
return { stopReason: "end_turn" };
}

let opened = [];
const agentCapabilities = {
  promptCapabilities: { image: process.argv[3] === "sees" },
  sessionCapabilities: { additionalDirectories: {} },
};
agent({ name: "fake" })
  .onRequest(methods.agent.initialize, () => ({ protocolVersion: 1, agentCapabilities }))
  .onRequest(methods.agent.session.new, ({ params }) => {
    opened = params.additionalDirectories;
    return { sessionId: "one" };
  })
  .onRequest(methods.agent.session.prompt, answer)
  .connect(ndJsonStream(output, Bun.stdin.stream()));
`;

let root: string;
let server: Server;
let origin: string;
let stop: AbortController;
let attending: Promise<void> | undefined;
let agents: Runner;

beforeEach(async () => {
  root = await mkdtemp(path.join(folder, "project-"));
  await writeFile(path.join(root, "A.tsx"), `<p className="a">A</p>\n`);
  await writeFile(path.join(folder, "agent.ts"), AGENT);
  agents = runner({ root, canvas: async () => origin + BASE, tell: () => {} });
  const handle = middleware(await loadProject(root), null, { agents });
  server = createServer((request, response) => handle(request, response, () => response.end()));
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  stop = new AbortController();
});

afterEach(async () => {
  stop.abort();
  await Promise.all([attending, agents.stop()]);
  attending = undefined;
  server.closeAllConnections();
  server.close();
});

const fake = (sees = false) => ({
  name: "fake",
  command: [process.execPath, path.join(folder, "agent.ts"), origin + API, sees ? "sees" : "blind"],
});

function start({ sandboxed = false, sees = false, asksToWrite = false } = {}) {
  attending = attend({
    canvas: origin + BASE,
    root,
    launch: { ...fake(sees), sandboxed, asksToWrite },
    tell: () => {},
    signal: stop.signal,
  });
}

async function control(route: string, body = {}, headers = {}): Promise<Result> {
  const reply = await fetch(`${origin}${API}${route}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  return (await reply.json()) as Result;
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
  let note: NoteData | undefined;
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(20)) {
    const notes = (await call("note.list", { resolved: "true" })) as unknown as NoteData[];
    note = notes.find((one) => one.id === id)!;
    if (holds(note)) return note;
  }
  throw new Error(`note ${id} never held: ${JSON.stringify(note)}`);
}

// Waits until the stand-in agent logged a run.
async function agentRan() {
  for (const deadline = Date.now() + 20_000; Date.now() < deadline; await Bun.sleep(20)) {
    if ((await runs()).length > 0) return;
  }
  throw new Error("the agent never ran");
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
}, 30_000);

test("an agent that stops without an answer leaves its last words, and a reply starts it again", async () => {
  start();
  const { id } = await add("ask");
  expect((await noteWhen(id, answered)).thread.at(-1)).toMatchObject({ text: "Which blue?" });

  await call("note.reply", { id: `${id}`, text: "fail" });
  const failed = await noteWhen(id, (note) => note.thread.length === 4 && answered(note));
  expect(failed.thread.at(-1)!.text).toBe(
    "I stopped with an error: it exited with code 3\nno quota",
  );
  expect(failed.state).toBe("taken");

  await call("note.reply", { id: `${id}`, text: "refuse" });
  const refused = await noteWhen(id, (note) => note.thread.length === 6 && answered(note));
  expect(refused.thread.at(-1)!.text).toBe("I stopped with an error: out of quota");
}, 30_000);

const edits = (file: string) => ({
  announced: {},
  asked: { kind: "edit", locations: [{ path: file }] },
});
const codexCall = (server: string) => ({
  announced: { kind: "execute", rawInput: { server }, _meta: { is_mcp_tool_call: true } },
  asked: { kind: "execute" },
});

test.each([
  ["a lienzo tool by its name", { announced: {}, asked: { name: "mcp__lienzo__class_set" } }, true],
  ["a lienzo tool named only when announced", codexCall("lienzo"), true],
  ["another server's tool", codexCall("mail"), false],
  ["a file of the project", edits("src/A.tsx"), true],
  ["a file above the project", edits("../A.tsx"), false],
  ["a git hook", edits(".git/hooks/pre-commit"), false],
  ["a shell command", { announced: {}, asked: { kind: "execute", name: "Bash" } }, false],
  ["a read of no file", { announced: {}, asked: { kind: "read" } }, false],
])(
  "an agent asks for %s",
  async (_, asks, allowed) => {
    start();
    const { id } = await add(JSON.stringify(asks));
    const { thread } = await noteWhen(id, answered);

    expect(thread.at(-1)!.text).toBe(allowed ? "allow_once" : "reject_once");
  },
  30_000,
);

test("an agent with its own sandbox may not leave it for a file", async () => {
  start({ sandboxed: true });
  const { id } = await add(JSON.stringify(edits("src/A.tsx")));

  expect((await noteWhen(id, answered)).thread.at(-1)!.text).toBe("reject_once");
}, 30_000);

test("a reply during a run stops it, and the next run reads the reply", async () => {
  start();
  const { id } = await add("hang");
  await agentRan();
  await call("note.reply", { id: `${id}`, text: "do it" });
  await noteWhen(id, ({ state }) => state === "resolved");

  expect(await runs()).toEqual([`${id} hang`, `${id} do it`]);
}, 30_000);

// What the canvas hears the agents do, one list for each change.
async function* workOf(signal: AbortSignal): AsyncGenerator<string[]> {
  const { body } = await fetch(`${origin}${API}events`, { signal });
  let text = "";
  for await (const chunk of body!.pipeThrough(new TextDecoderStream())) {
    const events = (text + chunk).split("\n\n");
    text = events.pop()!;
    for (const event of events) {
      const data = event.split(`event: ${AGENTS_WORKING}\ndata: `)[1];
      if (data) yield (JSON.parse(data) as AgentWork[]).map(({ doing }) => doing);
    }
  }
}

test("a canvas hears what the agent does until a person stops it for good", async () => {
  const work = workOf(stop.signal);
  const next = async () => (await work.next()).value;
  expect(await next()).toEqual([]);
  start();
  const { id } = await add("hang");
  expect(await next()).toEqual(["Starting"]);
  expect(await next()).toEqual(["Editing A.tsx"]);

  const late = workOf(stop.signal);
  expect((await late.next()).value).toEqual(["Editing A.tsx"]);

  await call("note.stop", { id: `${id}` });
  expect(await next()).toEqual([]);
  const other = await add("do it");
  const { state } = await noteWhen(other.id, (note) => note.state === "resolved");
  expect(state).toBe("resolved");
  expect(await runs()).toEqual([`${id} hang`, `${other.id} do it`]);

  await call("note.reply", { id: `${id}`, text: "do it" });
  await noteWhen(id, (note) => note.state === "resolved");
}, 30_000);

test.each([
  { sees: true, told: /^image-\w+\.gif, from the thread: image\/gif$/ },
  { sees: false, told: /cannot be shown/ },
])(
  "an agent gets the images of the thread, or hears of them: %o",
  async ({ sees, told }) => {
    const reply = await fetch(`${origin}${API}image`, { method: "POST", body: "GIF89a" });
    const { data } = (await reply.json()) as { data: { name: string } };
    start({ sees });
    const { id } = await call("note.add", {
      elements: `[{"at":"A.tsx:1:1"}]`,
      text: "look",
      images: JSON.stringify([data.name]),
    });

    expect((await noteWhen(id, answered)).thread.at(-1)!.text).toMatch(told);
  },
  30_000,
);

test("an agent gets the files of the thread, and may read them but not write them", async () => {
  const reply = await fetch(`${origin}${API}file?name=menu.csv`, { method: "POST", body: "a;3" });
  const { data } = (await reply.json()) as { data: { name: string } };
  const given = path.join(tmpdir(), "lienzo", "files", data.name, data.name);
  start();
  const said = async (text: string) => {
    const files = JSON.stringify([data.name]);
    const { id } = await call("note.add", { elements: `[{"at":"A.tsx:1:1"}]`, text, files });

    return (await noteWhen(id, answered)).thread.at(-1)!.text;
  };
  const asks = (kind: string, file: string) =>
    said(JSON.stringify({ announced: {}, asked: { kind, locations: [{ path: file }] } }));

  const told = await said("look");
  expect(told).toStartWith(`menu.csv, a file from the thread, is at ${given}.`);
  expect(told).toContain("```\na;3\n```");
  expect(told).toEndWith(` ${path.dirname(given)}`);
  expect(await readFile(given, "utf8")).toBe("a;3");
  expect(await asks("read", given)).toBe("allow_once");
  expect(await asks("edit", given)).toBe("reject_once");
  expect(await asks("read", path.join(path.dirname(given), "other.csv"))).toBe("reject_once");
}, 30_000);

test("an agent that asks to write does notes on different files at once, and those on one file in turn", async () => {
  await writeFile(path.join(root, "B.tsx"), `<p>B</p>\n`);
  start({ asksToWrite: true });
  const first = await add("hang");
  await agentRan();
  const same = await add("do it");
  const other = await call("note.add", { elements: `[{"at":"B.tsx:1:1"}]`, text: "do it" });
  await noteWhen(other.id, ({ state }) => state === "resolved");
  expect(await runs()).toEqual([`${first.id} hang`, `${other.id} do it`]);

  await call("note.stop", { id: `${first.id}` });
  await noteWhen(same.id, ({ state }) => state === "resolved");
}, 30_000);

test("a note does not wait for the last words of the agent before it on its file", async () => {
  start({ asksToWrite: true });
  const first = await add("talk on");
  const same = await add("do it");
  await noteWhen(same.id, ({ state }) => state === "resolved");
  expect(await runs()).toEqual([`${first.id} talk on`, `${same.id} do it`]);
}, 30_000);

// Sends what lienzo sends for the agent it started on a note.
async function sendFor(note: number, route: string, body: unknown) {
  const reply = await fetch(`${origin}${API}${route}`, {
    method: "POST",
    headers: agentHeaders("fake", `${note}`),
    body: JSON.stringify(body),
  });

  return reply.status === 204 ? undefined : reply.json();
}

const works = (note: number, doing: string) => sendFor(note, "working", { note, doing });
const runFor = (note: number, name: string, params: Record<string, string>) =>
  sendFor(note, "run", { name, params }) as Promise<Result>;
const write = (note: number, file: string, text: string) =>
  runFor(note, "text.set", { at: `${file}:1:1`, text });

async function twoAtWork(): Promise<[number, number]> {
  for (const file of ["A.tsx", "B.tsx", "C.tsx"]) {
    await writeFile(path.join(root, file), `<p>${file[0]}</p>\n`);
  }
  await Bun.$`git init -q && git add -A`.cwd(root);

  const ids: number[] = [];
  for (const text of ["one", "two"]) {
    const { id } = await add(text);
    await runFor(id, "note.take", { id: `${id}` });
    await works(id, "Starting");
    ids.push(id);
  }

  return ids as [number, number];
}

test("a file goes to one agent at a time, and undo takes back what each one did", async () => {
  const [one, two] = await twoAtWork();
  const textOf = (file: string) => readFile(path.join(root, file), "utf8");
  expect(await write(one, "A.tsx", "first")).toMatchObject({ ok: true });
  expect(await write(two, "B.tsx", "second")).toMatchObject({ ok: true });
  const waiting = write(two, "A.tsx", "both");
  const held = sendFor(two, "hold", ["A.tsx", "C.tsx"]);

  const done = await runFor(one, "note.resolve", { id: `${one}` });
  expect(done).toMatchObject({ data: { changed: { files: ["A.tsx"] } } });
  expect(await waiting).toMatchObject({ ok: true });
  expect(await held).toEqual({ held: true });
  await writeFile(path.join(root, "C.tsx"), "by hand");
  const last = await runFor(two, "note.resolve", { id: `${two}` });
  expect(last).toMatchObject({ data: { changed: { files: ["A.tsx", "B.tsx", "C.tsx"] } } });

  await call("note.undo", { id: `${two}` });
  expect([await textOf("A.tsx"), await textOf("B.tsx")]).toEqual(["<p>first</p>\n", "<p>B</p>\n"]);
  await call("note.undo", { id: `${one}` });
  expect(await textOf("A.tsx")).toBe("<p>A</p>\n");
}, 30_000);

test("the work of an agent that is stopped counts, and the next run goes on with it", async () => {
  const [one] = await twoAtWork();
  await Bun.$`git -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false commit -qm start`.cwd(
    root,
  );
  const id = `${one}`;
  const put = (file: string, text: string) => writeFile(path.join(root, file), text);
  const foreign = async () => {
    const changes = (await call("change.list", {})) as unknown as ChangeData[];

    return changes.map((change) => [change.file, change.foreign]);
  };

  await put("A.tsx", "half");
  await put("C.tsx", "half");
  await call("note.stop", { id });
  await works(one, "");
  expect(await foreign()).toEqual([
    ["A.tsx", null],
    ["C.tsx", null],
  ]);
  const stopped = await noteWhen(one, ({ changed }) => changed !== null);
  expect(stopped).toMatchObject({ state: "open", changed: { files: ["A.tsx", "C.tsx"] } });

  await put("B.tsx", "by hand");
  await put("C.tsx", "by hand");
  await call("note.reply", { id, text: "go on" });
  await runFor(one, "note.take", { id });
  await works(one, "Starting");
  await put("A.tsx", "whole");
  await put("C.tsx", "whole");
  const done = await runFor(one, "note.resolve", { id });
  expect(done).toMatchObject({ data: { changed: { files: ["A.tsx", "C.tsx"] } } });
  expect(await foreign()).toEqual([
    ["A.tsx", null],
    ["C.tsx", "C.tsx held other changes before lienzo edited it"],
  ]);

  await call("note.undo", { id });
  const texts = ["A.tsx", "B.tsx", "C.tsx"].map((file) => readFile(path.join(root, file), "utf8"));
  expect(await Promise.all(texts)).toEqual(["<p>A</p>\n", "by hand", "by hand"]);
}, 30_000);

test("work undone while an agent goes on is not counted as that agent's", async () => {
  const [one, two] = await twoAtWork();
  await write(one, "A.tsx", "first");
  await write(two, "B.tsx", "second");
  await runFor(one, "note.resolve", { id: `${one}` });
  await call("note.undo", { id: `${one}` });

  const last = await runFor(two, "note.resolve", { id: `${two}` });
  expect(last).toMatchObject({ data: { changed: { files: ["B.tsx"] } } });
}, 30_000);

test("of two agents that wait for each other, one is refused and the other goes on", async () => {
  const [one, two] = await twoAtWork();
  await write(one, "A.tsx", "first");
  await write(two, "B.tsx", "second");
  const waits = [
    write(one, "B.tsx", "mine").then((result) => ({ note: one, result })),
    write(two, "A.tsx", "mine").then((result) => ({ note: two, result })),
  ];

  const refused = await Promise.race(waits);
  expect(refused.result).toMatchObject({
    ok: false,
    reason: expect.stringContaining("is changing"),
  });
  await works(refused.note, "");
  expect((await Promise.all(waits)).filter(({ result }) => result.ok)).toHaveLength(1);
}, 30_000);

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
}, 30_000);

test("the canvas stops the agent and starts it again, one at a time", async () => {
  await agents.call(fake());
  const { id } = await add("hang");
  await noteWhen(id, ({ state }) => state === "taken");
  expect(await control("agents/start", { name: "fake" })).toMatchObject({
    ok: false,
    reason: expect.stringContaining("already does the notes"),
  });

  expect((await control("agents/stop")).ok).toBe(true);
  expect((await noteWhen(id, answered)).thread.at(-1)!.text).toContain("I was stopped");
  const later = await add("do it");
  expect((await call("note.list", {})) as unknown as NoteData[]).toContainEqual(
    expect.objectContaining({ id: later.id, state: "open" }),
  );

  expect((await control("agents/start", { name: "fake" })).ok).toBe(true);
  await noteWhen(later.id, ({ state }) => state === "resolved");
}, 30_000);

test("only the developer starts an agent, and only one that is known here", async () => {
  await agents.call(fake());
  await agents.stop();
  const asked = { name: "fake" };

  for (const headers of [{ [GUEST]: "1" }, { [WHO]: BY_LINK }, agentHeaders("fake")]) {
    expect(await control("agents", {}, headers)).toMatchObject({ ok: false });
    expect(await control("agents/start", asked, headers)).toMatchObject({ ok: false });
  }
  expect(await control("agents/start", { name: `${process.execPath} -e 1` })).toMatchObject({
    ok: false,
    reason: expect.stringContaining("no agent called"),
  });

  const note = await add("do it");
  expect((await control("agents/start", asked)).ok).toBe(true);
  await noteWhen(note.id, ({ state }) => state === "resolved");
}, 30_000);

test("a note whose run ended with the dev server says so", async () => {
  const { id } = await add("do it");
  await call("note.take", { id: `${id}` }, { "x-lienzo-actor": "agent", "x-lienzo-agent": "fake" });
  start();

  expect((await noteWhen(id, answered)).thread.at(-1)!.text).toContain("I was stopped");
  expect(await runs()).toEqual([]);
}, 30_000);
