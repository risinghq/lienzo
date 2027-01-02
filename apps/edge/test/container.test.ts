import { afterAll, beforeAll, beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import type { StopParams } from "@cloudflare/containers";
import { parseConfig } from "@risinghq/lienzo/config";
import { getPlatformProxy } from "wrangler";
import { addProject, findProject, saveNetwork } from "../src/records/db.ts";
import { digestOf, draftChanges, draftCommit } from "../src/records/drafts.ts";
import { admit, recordEnd } from "../src/records/hours.ts";
import { migrate } from "./d1.ts";

const platform = await getPlatformProxy<{ DB: D1Database; CAPTURES: R2Bucket }>({
  persist: false,
});
const { DB: db, CAPTURES: bucket } = platform.env;
beforeAll(() => migrate(db));
afterAll(() => platform.dispose());

const SHA = "a".repeat(40);
const SIGNALLED: StopParams = { exitCode: 143, reason: "runtime_signal" };

// Stands in for @cloudflare/containers: the runtime's container and the
// library's scheduler, which bun cannot load.
class FakeContainer {
  env = { DB: db, CAPTURES: bucket };
  ctx = {
    container: { running: false },
    storage: {
      kept: new Map<string, unknown>(),
      async get(key: string) {
        return this.kept.get(key);
      },
      async put(key: string, value: unknown) {
        this.kept.set(key, value);
      },
    },
  };
  reached: string[] = [];

  // What the canvas holds, or null when the repository commits its own.
  settings: unknown = null;

  // What the session's server answers of how lienzo did.
  trace: unknown = { steps: [], entries: [] };

  // The files the session changed.
  changed: unknown = [];
  controlGate?: Promise<void>;
  controlDown = false;
  actions: string[] = [];
  started = 0;
  stopped = 0;
  scheduled: string[] = [];

  allowedHosts: string[] = [];
  async setAllowedHosts(hosts: string[]) {
    this.allowedHosts = hosts;
  }

  async startAndWaitForPorts() {
    if (!this.ctx.container.running) {
      this.ctx.container.running = true;
      this.started++;
      await (this as unknown as { onStart(): Promise<void> }).onStart();
    }
  }

  async containerFetch(request: Request, port: number) {
    const { pathname } = new URL(request.url);
    this.reached.push(`${request.method} ${port} ${pathname}`);
    await this.controlGate;
    if (this.controlDown) throw new Error("the control server is not listening");
    this.actions.push(`answer ${pathname}`);

    if (pathname === "/trace") return Response.json(this.trace);
    if (pathname === "/changed") return Response.json({ sha: SHA, changed: this.changed });

    return pathname === "/settings"
      ? Response.json({ ok: true, settings: this.settings })
      : new Response("from the container");
  }

  async stop() {
    this.actions.push("stop");
    this.controlDown = true;
    this.ctx.container.running = false;
    this.stopped++;
    await (this as unknown as { onStop(how: StopParams): Promise<void> }).onStop(SIGNALLED);
  }

  async schedule(_seconds: number, callback: string) {
    this.scheduled.push(callback);
  }

  onStart() {}
}

mock.module("@cloudflare/containers", () => ({ Container: FakeContainer }));

const { SessionRunner, SESSION_IDLE_SECONDS } = await import("../src/sessions/session-runner.ts");

type Runner = InstanceType<typeof SessionRunner> & FakeContainer;

const start = () =>
  new Request("http://session/_lienzo_control/start", {
    method: "POST",
    body: "{}",
    headers: { "x-lienzo-session": session },
  });
const page = () =>
  new Request("http://localhost:8080/", { headers: { "sec-fetch-mode": "navigate" } });
const command = () => new Request("http://localhost:8080/__lienzo/api/edit", { method: "POST" });
// The project's own fetch, or the dev client's liveness ping.
const poll = () =>
  new Request("http://localhost:8080/api/status", { headers: { "sec-fetch-mode": "cors" } });
// What an open tab tells of its pages.
const seen = () => new Request("http://localhost:8080/__lienzo/api/seen", { method: "POST" });
const stream = () =>
  new Request("http://localhost:8080/__lienzo/events", {
    headers: { accept: "text/event-stream" },
  });
const socket = () =>
  new Request("http://localhost:8080/__lienzo/mirror", { headers: { upgrade: "websocket" } });

let now = Date.UTC(2026, 11, 4);
const advance = (seconds: number) => setSystemTime((now += seconds * 1000));

// Runs the scheduled idle checks, as the library's alarm would.
async function runChecks(runner: Runner) {
  const pending = runner.scheduled.splice(0);
  for (const callback of pending)
    await (runner as unknown as Record<string, () => Promise<void>>)[callback]!();
}

const rowOf = (id: string) =>
  db
    .prepare("SELECT seen, ended FROM sessions WHERE id = ?")
    .bind(id)
    .first<{ seen: number; ended: number | null }>();

let runner: Runner;
let session: string;
beforeEach(async () => {
  setSystemTime(now);
  session = crypto.randomUUID();
  await admit(db, { id: session, name: "site" }, now);
  runner = new (SessionRunner as unknown as new () => Runner)();
});
// Every test file runs in one process, so the clock would stay set for the next.
afterAll(() => void setSystemTime());

test("an open tab's streams and polling do not keep an idle session running", async () => {
  await runner.fetch(start());
  advance(SESSION_IDLE_SECONDS / 2);
  await runner.fetch(stream());
  await runner.fetch(socket());
  await runner.fetch(poll());
  await runner.fetch(seen());

  advance(SESSION_IDLE_SECONDS / 2 - 60);
  await runChecks(runner);
  expect(runner.stopped).toBe(0);

  advance(60);
  await runChecks(runner);
  expect(runner.stopped).toBe(1);
});

test("a canvas command renews the session", async () => {
  await runner.fetch(start());
  advance(SESSION_IDLE_SECONDS - 60);
  await runner.fetch(command());
  advance(120);
  await runChecks(runner);

  expect(runner.stopped).toBe(0);
  expect(runner.scheduled).toEqual(["stopWhenIdle"]);
});

test("a session in use reports its hours, and stops after 8 of them", async () => {
  const opened = now;
  await runner.fetch(start());

  for (let hour = 1; hour < 8; hour++) {
    advance(3600);
    await runner.fetch(command());
    await runChecks(runner);
  }
  expect(await rowOf(session)).toEqual({ seen: opened + 7 * 3_600_000, ended: null });
  expect(runner.stopped).toBe(0);

  advance(3600);
  await runner.fetch(command());
  await runChecks(runner);
  expect(runner.stopped).toBe(1);
  expect((await rowOf(session))?.ended).toBe(now);
});

test("a session goes on while the registry is away", async () => {
  await runner.fetch(start());
  runner.env = {
    CAPTURES: bucket,
    DB: {
      prepare: () => {
        throw new Error("D1 is away");
      },
    } as unknown as D1Database,
  };
  advance(60);
  await runChecks(runner);

  expect(runner.stopped).toBe(0);
  expect(runner.scheduled).toEqual(["stopWhenIdle"]);
});

test("the frames drawn in a session are kept in its project, each minute and at its end", async () => {
  const user = `owner-${session}`;
  const project = { owner: user, repo: "acme/site", root: "", config: parseConfig("{}") };
  await db
    .prepare("INSERT INTO users (login, github_id, created) VALUES (?, 1, 0)")
    .bind(user)
    .run();
  const id = await addProject(db, project, now);
  const opened = crypto.randomUUID();
  await admit(db, { id: opened, name: "site", owner: user, project: id }, now);
  const framesOf = async () => (await findProject(db, id))!.config.frames.map(({ path }) => path);

  await saveNetwork(db, id, ["api.example.com"]);

  session = opened;
  await runner.fetch(start());
  expect(runner.allowedHosts).toContain("api.example.com");
  runner.settings = { dev: "rm", frames: [{ id: "home", path: "/" }] };
  advance(60);
  await runChecks(runner);
  expect(await framesOf()).toEqual(["/"]);

  // The container runs the project's code, so only frames that read as frames are kept.
  runner.settings = { frames: "all of them" };
  advance(60);
  await runChecks(runner);
  expect(await framesOf()).toEqual(["/"]);

  runner.settings = { frames: [{ id: "about", path: "/about" }] };
  await runner.end();
  expect(await framesOf()).toEqual(["/about"]);
  expect((await findProject(db, id))!.config.dev).toBe(project.config.dev);
});

test("what a session changed is kept until it is proposed", async () => {
  const user = `owner-${session}`;
  const project = { owner: user, repo: "acme/site", root: "", config: parseConfig("{}") };
  await db
    .prepare("INSERT INTO users (login, github_id, created) VALUES (?, 2, 0)")
    .bind(user)
    .run();
  const place = { project: await addProject(db, project, now), base: "fix/menu" };
  const opened = crypto.randomUUID();
  await admit(db, { id: opened, name: "site", owner: user, ...place }, now);

  session = opened;
  await runner.fetch(start());
  const first = [{ path: "app/[id]/page.tsx", content: "one" }];
  runner.changed = first;
  advance(60);
  await runChecks(runner);
  expect(await draftChanges(bucket, place, SHA)).toEqual(first);
  expect(await draftChanges(bucket, place, "b".repeat(40))).toBeUndefined();

  // The container runs the project's code, so a file outside the repository is
  // refused and the last draft stays.
  runner.changed = [{ path: "../outside", content: "two" }];
  advance(60);
  await runChecks(runner);
  expect(await draftChanges(bucket, place, SHA)).toEqual(first);

  // Proposed changes are no draft, until one of the files changes again.
  runner.changed = first;
  await runner.settle(await digestOf(first));
  advance(60);
  await runChecks(runner);
  expect(await draftCommit(bucket, place)).toBeUndefined();

  const second = [{ path: "app/[id]/page.tsx", content: "two" }];
  runner.changed = second;
  await runner.end();
  expect(await draftChanges(bucket, place, SHA)).toEqual(second);
});

test("how lienzo did in a session is checked, kept once, and for 30 days", async () => {
  const eventsOf = async () => {
    const kept = await db
      .prepare("SELECT kind, name, at, ms FROM events WHERE session = ? ORDER BY at, n")
      .bind(session)
      .all();

    return kept.results;
  };
  const install = { name: "install", at: now, ms: 900 };
  const edit = { n: 1, at: now + 1, kind: "shown", name: "edit", ms: 40 };
  const ofTheFuture = { n: 2, at: now * 2, kind: "command", name: "text.set", ms: 5 };

  await runner.fetch(start());
  runner.trace = {
    steps: [install],
    entries: [edit, null, { ...edit, kind: "other" }, { ...edit, at: "x" }],
  };
  advance(60);
  await runChecks(runner);
  runner.trace = { steps: [install], entries: [ofTheFuture] };
  await runner.end();

  expect(await eventsOf()).toEqual([
    { kind: "start", name: "install", at: install.at, ms: 900 },
    { kind: "shown", name: "edit", at: edit.at, ms: 40 },
    { kind: "end", name: "closed", at: now, ms: null },
    { kind: "command", name: "text.set", at: now, ms: 5 },
  ]);

  advance(31 * 24 * 3600);
  await runner.onStop(SIGNALLED);
  expect(await eventsOf()).toEqual([{ kind: "end", name: "closed", at: now, ms: null }]);
});

test("an owner's end and the idle check collect the session once", async () => {
  await runner.fetch(start());
  runner.reached.length = 0;
  runner.actions.length = 0;

  let openControl!: () => void;
  runner.controlGate = new Promise((resolve) => {
    openControl = resolve;
  });
  const ending = runner.end();
  const checking = runChecks(runner);
  openControl();
  runner.controlGate = undefined;
  await Promise.all([ending, checking]);

  expect([...runner.reached].sort()).toEqual([
    "GET 8081 /changed",
    "GET 8081 /settings",
    "GET 8081 /trace",
  ]);
  expect(runner.actions.at(-1)).toBe("stop");
  expect(runner.stopped).toBe(1);
});

test("an alarm that meets an externally ended session closes it as closed", async () => {
  await runner.fetch(start());
  await recordEnd(db, session, now);
  advance(60);
  await runChecks(runner);

  const end = await db
    .prepare("SELECT name FROM events WHERE session = ? AND kind = 'end'")
    .bind(session)
    .first<{ name: string }>();
  expect(end?.name).toBe("closed");
  expect(runner.stopped).toBe(1);
});

// Cloudflare replaces a session's object while its container goes on.
function replaced(old: Runner): Runner {
  const next = new (SessionRunner as unknown as new () => Runner)();
  next.ctx = old.ctx;
  next.scheduled = old.scheduled;

  return next;
}

test("a session whose object is replaced still ends when it has been idle", async () => {
  await runner.fetch(start());
  advance(60);
  await runChecks(runner);

  runner = replaced(runner);
  advance(SESSION_IDLE_SECONDS - 60);
  await runChecks(runner);

  expect(runner.stopped).toBe(1);
});

test("a session whose object is replaced as it ends keeps the reason", async () => {
  await runner.fetch(start());
  // The signal is sent, and the next object is the one that hears of the stop.
  runner.stop = async () => {};
  await runner.end();
  await replaced(runner).onStop(SIGNALLED);

  const end = await db
    .prepare("SELECT name FROM events WHERE session = ? AND kind = 'end'")
    .bind(session)
    .first<{ name: string }>();
  expect(end?.name).toBe("closed");
});

test("nothing starts a stopped session again, since its clone is gone", async () => {
  await runner.fetch(start());
  advance(SESSION_IDLE_SECONDS);
  await runChecks(runner);
  expect(runner.stopped).toBe(1);

  for (const request of [page(), command(), poll(), stream(), socket()]) {
    const answer = await runner.fetch(request);
    expect(answer.status).toBe(410);
    expect(await answer.text()).toContain("This session has ended");
  }
  expect(runner.started).toBe(1);
});

test("a viewer's mirror comes from the session server", async () => {
  await runner.fetch(start());
  runner.reached.length = 0;

  await runner.fetch(
    new Request("http://localhost:8080/__lz/mirror?frame=1x1:/", {
      headers: { upgrade: "websocket" },
    }),
  );

  expect(runner.reached).toEqual(["GET 8081 /__lz/mirror"]);
});

test("revoking the links of a stopped session does not start it", async () => {
  await runner.raiseEpoch(1);

  expect(runner.reached).toEqual([]);
  expect(runner.started).toBe(0);
});
