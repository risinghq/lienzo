import type { Manifest, Store } from "../capture/store.ts";
import { JOB_LIMIT_MS, type Done, type Job, type Runner } from "./job.ts";

type Limits = {
  limit?: number;
  // Ends the server once a job overruns. The job's processes cannot be
  // cancelled from here, and the container stops when its server exits.
  exit?: () => void;
};

// Settles to a refusal once `limit` passes, and ends the server soon after,
// late enough for the refusal to reach the caller.
function bounded(work: Promise<Done>, limit: number, exit: () => void): Promise<Done> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const overrun = new Promise<Done>((resolve) => {
    timer = setTimeout(() => {
      resolve({ ok: false, reason: `the job ran past ${limit / 60_000} minutes` });
      setTimeout(exit, 1000);
    }, limit);
  });

  return Promise.race([work, overrun]).finally(() => clearTimeout(timer));
}

// A job runner behind HTTP, for a container that holds no credentials:
//
//   POST /run              body: Job JSON  -> {ok: true, commit} or {ok: false, reason}
//   GET  /manifests/<sha>                  -> the Manifest the job stored
//   GET  /blobs/<hash>                     -> a PNG the job stored
//
// The caller runs the job, then reads the capture out and files it where it
// keeps captures. Jobs run one at a time.
export function jobServer(
  runner: Runner,
  store: Store,
  port: number,
  { limit = JOB_LIMIT_MS, exit = () => process.exit(1) }: Limits = {},
) {
  let running: Promise<unknown> = Promise.resolve();

  return Bun.serve({
    port,
    idleTimeout: 0,
    async fetch(request) {
      const [, kind, id] = new URL(request.url).pathname.split("/");

      if (request.method === "POST" && kind === "run") {
        const { token, ...job } = (await request.json()) as Job & { token?: string };
        const authed = token
          ? { ...job, repo: job.repo.replace("https://", `https://x-access-token:${token}@`) }
          : job;
        const done = running.then(() => bounded(runner.run(authed, store), limit, exit));
        running = done.catch(() => {});
        // Git echoes the clone URL, so a reason must not carry the token out.
        const hide = (reason: string) => (token ? reason.replaceAll(token, "***") : reason);
        const result = await done.catch((error: unknown) => ({
          ok: false as const,
          reason: error instanceof Error ? error.message : String(error),
        }));
        if (!result.ok) result.reason = hide(result.reason);

        return result.ok
          ? Response.json({
              ok: true,
              commit: result.manifest.commit,
              changed: result.changed,
            })
          : Response.json(result, { status: 422 });
      }

      if (request.method === "GET" && kind === "manifests" && id) {
        const manifest: Manifest | undefined = await store.getManifest(id);
        return manifest
          ? Response.json(manifest)
          : new Response("no such manifest", { status: 404 });
      }

      if (request.method === "GET" && kind === "blobs" && id) {
        const bytes = await store.getBlob(id);
        return bytes
          ? new Response(new Uint8Array(bytes))
          : new Response("no such blob", { status: 404 });
      }

      return new Response("not found", { status: 404 });
    },
  });
}
