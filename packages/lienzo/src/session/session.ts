import { rm } from "node:fs/promises";
import path from "node:path";
import { changesOf, cloneAt, type Change } from "../job/job.ts";
import { MIRROR_PATH } from "../mirror/transport.ts";
import { Watchers } from "../mirror/watchers.ts";
import { CONFIG } from "../project/config.ts";

// What a session opens in its clone: the dev server, reachable on the session's
// public port, the address it has inside the container, and the path of the
// canvas on it.
export type Opened = { site: string; canvas: string; close(): Promise<void> };

export type Open = (dir: string) => Promise<Opened>;

// The control side of a hosted authoring session, for a container that holds no
// credentials. The caller starts it once; the dev server then answers on its
// own port.
//
//   POST /start    body: {repo, sha, token?, root?, config?}
//                                             -> {ok: true, canvas} or {ok: false, reason}
//   GET  /changed                             -> {repo, sha, changed}, the files the edits wrote
//   GET  /__lz/mirror?frame=KEY               -> a websocket with the frame's mirror, for a viewer
//   POST /dismiss                             -> closes every mirror, once their links are revoked
//
// A session is one clone and one dev server. A second start is refused.
//
// `root` is the folder of the clone the project lives in. `config` is the
// project's stored lienzo.json: it is written into that folder when the commit
// has none, and is not a change until an edit alters it.
export function sessionServer(open: Open, work: string, port: number) {
  // `repo` is kept without the token.
  let started:
    | { dir: string; repo: string; sha: string; opened: Opened; seeded?: Change }
    | undefined;
  let starting = false;
  let watchers: Watchers | undefined;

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

      if (request.method === "POST" && pathname === "/dismiss") {
        watchers?.dismiss();

        return Response.json({ ok: true });
      }

      if (request.method === "POST" && pathname === "/start") {
        if (starting || started)
          return Response.json({ ok: false, reason: "started" }, { status: 409 });
        starting = true;

        const {
          token,
          repo,
          sha,
          root = "",
          config,
        } = (await request.json()) as {
          repo: string;
          sha: string;
          token?: string;
          root?: string;
          config?: unknown;
        };
        // Git echoes the clone URL, so a reason must not carry the token out.
        const hide = (reason: string) => (token ? reason.replaceAll(token, "***") : reason);
        const url = token ? repo.replace("https://", `https://x-access-token:${token}@`) : repo;
        let dir: string | undefined;
        try {
          dir = await cloneAt(work, url, sha);
          const project = path.join(dir, root);
          const file = path.join(project, CONFIG);
          let seeded: Change | undefined;
          if (config !== undefined && !(await Bun.file(file).exists())) {
            const content = `${JSON.stringify(config, null, 2)}\n`;
            await Bun.write(file, content);
            seeded = { path: path.relative(dir, file), content };
          }
          started = { dir, repo, sha, opened: await open(project), seeded };
          watchers = new Watchers(started.opened.site);

          return Response.json({ ok: true, canvas: started.opened.canvas });
        } catch (error) {
          if (dir) await rm(dir, { recursive: true, force: true });
          const reason = error instanceof Error ? error.message : String(error);

          return Response.json({ ok: false, reason: hide(reason) }, { status: 422 });
        } finally {
          starting = false;
        }
      }

      if (request.method === "GET" && pathname === "/changed") {
        if (!started) return Response.json({ ok: false, reason: "not started" }, { status: 409 });
        const { seeded } = started;
        const changed = (await changesOf(started.dir)).filter(
          (file) => !(seeded && file.path === seeded.path && file.content === seeded.content),
        );

        return Response.json({ ok: true, repo: started.repo, sha: started.sha, changed });
      }

      return new Response("not found", { status: 404 });
    },
  });
}
