import { rm } from "node:fs/promises";
import path from "node:path";
import { changesOf, cloneAt } from "../job/job.ts";
import { MIRROR_PATH } from "../mirror/transport.ts";
import { Watchers } from "../mirror/watchers.ts";
import { keepSettings, settingsFile, settingsText } from "../project/settings.ts";
import { API, type TraceEntry } from "../protocol.ts";

// What a session opens in its clone: the dev server, reachable on the session's
// public port, the address it has inside the container, and the path of the
// canvas on it.
export type Opened = { site: string; canvas: string; close(): Promise<void> };

// What a start is doing, in the order it does it.
export type Step = "clone" | "install" | "serve";

// A step of the start that is over, and how long it took. `at` is when it began.
export type Taken = { name: Step; at: number; ms: number };

// What GET /trace answers: the steps of the start, and what the dev server
// traced since.
export type Trace = { steps: Taken[]; entries: TraceEntry[] };

export type Report = (step: Step) => void;

export type Open = (dir: string, report: Report) => Promise<Opened>;

// What to open. `root` is the folder of the clone the project lives in.
// `config` is the project's stored settings.
type Wanted = { repo: string; sha: string; token?: string; root?: string; config?: unknown };

// `repo` is kept without the token. `project` is the folder in the clone.
type Started = { dir: string; project: string; repo: string; sha: string; opened: Opened };

async function start(open: Open, work: string, wanted: Wanted, report: Report): Promise<Started> {
  const { token, repo, sha, root = "", config } = wanted;
  const url = token ? repo.replace("https://", `https://x-access-token:${token}@`) : repo;
  let dir: string | undefined;

  try {
    report("clone");
    dir = await cloneAt(work, url, sha);
    const project = path.resolve(dir, root);
    await keepSettings(project, config);

    return { dir, project, repo, sha, opened: await open(project, report) };
  } catch (error) {
    if (dir) await rm(dir, { recursive: true, force: true });
    const reason = error instanceof Error ? error.message : String(error);

    // Git echoes the clone URL, so a reason must not carry the token out.
    throw new Error(token ? reason.replaceAll(token, "***") : reason);
  }
}

// A dev server that is down has no more to say than what it said before.
async function tracedBy(site: string, after: number): Promise<TraceEntry[]> {
  try {
    const answer = await fetch(new URL(`${API}trace?after=${after}`, site));

    return answer.ok ? ((await answer.json()) as TraceEntry[]) : [];
  } catch {
    return [];
  }
}

// The control side of a hosted authoring session, for a container that holds no
// credentials. The dev server answers on its own port once it is started.
//
//   POST /start    body: {repo, sha, token?, root?, config?}
//                                             -> {ok: true, canvas} or {ok: false, reason}
//   GET  /step                                -> {step}, what a start is doing, null before one
//   GET  /trace?after=N                       -> {steps, entries}, how lienzo itself did
//   GET  /changed                             -> {repo, sha, changed}, the files the edits wrote
//   GET  /settings                            -> {ok, settings}, null when the repository holds them
//   GET  /__lz/mirror?frame=KEY               -> a websocket with the frame's mirror, for a viewer
//
// A session is one clone and one dev server. A second start of the same commit
// waits for the first and gets its answer, so a page that reloads while the
// session starts can ask again. A start of anything else is refused.
export function sessionServer(open: Open, work: string, port: number) {
  let starting: { key: string; done: Promise<Started> } | undefined;
  let started: Started | undefined;
  let watchers: Watchers | undefined;
  let step: Step | null = null;
  let steps: Taken[] = [];

  function begin(key: string, wanted: Wanted): Promise<Started> {
    let began = Date.now();
    let current: Step | undefined;
    const enter = (next?: Step) => {
      const now = Date.now();
      if (current) steps.push({ name: current, at: began, ms: now - began });
      began = now;
      current = next;
    };

    steps = [];
    const done = start(open, work, wanted, (now) => {
      step = now;
      enter(now);
    }).finally(() => enter());
    starting = { key, done };
    done.then(
      (made) => {
        started = made;
        watchers = new Watchers(made.opened.site);
      },
      () => {
        // A start that failed left nothing, so the next one begins again.
        starting = undefined;
      },
    );

    return done;
  }

  return Bun.serve<string>({
    port,
    idleTimeout: 0,
    websocket: {
      open: (socket) => watchers?.join(socket),
      close: (socket) => watchers?.leave(socket),
      message() {},
    },
    async fetch(request, server) {
      const { pathname, searchParams } = new URL(request.url);

      if (pathname === MIRROR_PATH) {
        const frame = searchParams.get("frame");
        if (!watchers) return new Response("not started", { status: 409 });
        if (!frame) return new Response("name a frame", { status: 400 });

        return server.upgrade(request, { data: frame })
          ? undefined
          : new Response("a websocket", { status: 426 });
      }

      if (request.method === "POST" && pathname === "/start") {
        const wanted = (await request.json()) as Wanted;
        const key = JSON.stringify([wanted.repo, wanted.sha, wanted.root ?? ""]);
        if (starting && starting.key !== key) {
          return Response.json({ ok: false, reason: "started" }, { status: 409 });
        }

        try {
          const { opened } = await (starting?.done ?? begin(key, wanted));

          return Response.json({ ok: true, canvas: opened.canvas });
        } catch (error) {
          return Response.json({ ok: false, reason: (error as Error).message }, { status: 422 });
        }
      }

      if (request.method === "GET" && pathname === "/step") return Response.json({ step });

      if (request.method === "GET" && pathname === "/trace") {
        const after = Number(searchParams.get("after") ?? 0);
        const entries = started ? await tracedBy(started.opened.site, after) : [];

        return Response.json({ steps, entries } satisfies Trace);
      }

      if (request.method === "GET" && (pathname === "/changed" || pathname === "/settings")) {
        if (!started) return Response.json({ ok: false, reason: "not started" }, { status: 409 });

        if (pathname === "/settings") {
          const settings = await settingsFile(started.project);
          const held = settings.committed ? null : JSON.parse(await settingsText(settings));

          return Response.json({ ok: true, settings: held });
        }

        const { repo, sha, dir } = started;

        return Response.json({ ok: true, repo, sha, changed: await changesOf(dir) });
      }

      return new Response("not found", { status: 404 });
    },
  });
}
