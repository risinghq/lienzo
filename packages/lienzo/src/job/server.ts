import type { Manifest, Store } from "../capture/store.ts";
import type { Job, Runner } from "./job.ts";

// A job runner behind HTTP, for a container that holds no credentials:
//
//   POST /run              body: Job JSON  -> {ok: true, commit} or {ok: false, reason}
//   GET  /manifests/<sha>                  -> the Manifest the job stored
//   GET  /blobs/<hash>                     -> a PNG the job stored
//
// The caller runs the job, then reads the capture out and files it where it
// keeps captures. Jobs run one at a time.
export function jobServer(runner: Runner, store: Store, port: number) {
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
        const done = running.then(() => runner.run(authed, store));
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
