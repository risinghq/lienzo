import { rm } from "node:fs/promises";
import { changesOf, cloneAt, type Change } from "../job/job.ts";

// What a session opens in its clone: the dev server, reachable on the session's
// public port, and the path of the canvas on it.
export type Opened = { canvas: string; close(): Promise<void> };

export type Open = (dir: string) => Promise<Opened>;

// The control side of a hosted authoring session, for a container that holds no
// credentials. The caller starts it once; the dev server then answers on its
// own port.
//
//   POST /start    body: {repo, sha, token?}  -> {ok: true, canvas} or {ok: false, reason}
//   GET  /changed                             -> {repo, sha, changed}, the files the edits wrote
//
// A session is one clone and one dev server. A second start is refused.
export function sessionServer(open: Open, work: string, port: number) {
  // `repo` is kept without the token.
  let started: { dir: string; repo: string; sha: string; opened: Opened } | undefined;
  let starting = false;

  return Bun.serve({
    port,
    idleTimeout: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);

      if (request.method === "POST" && pathname === "/start") {
        if (starting || started)
          return Response.json({ ok: false, reason: "started" }, { status: 409 });
        starting = true;

        const { token, repo, sha } = (await request.json()) as {
          repo: string;
          sha: string;
          token?: string;
        };
        // Git echoes the clone URL, so a reason must not carry the token out.
        const hide = (reason: string) => (token ? reason.replaceAll(token, "***") : reason);
        const url = token ? repo.replace("https://", `https://x-access-token:${token}@`) : repo;
        let dir: string | undefined;
        try {
          dir = await cloneAt(work, url, sha);
          started = { dir, repo, sha, opened: await open(dir) };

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
        const changed: Change[] = await changesOf(started.dir);

        return Response.json({ ok: true, repo: started.repo, sha: started.sha, changed });
      }

      return new Response("not found", { status: 404 });
    },
  });
}
