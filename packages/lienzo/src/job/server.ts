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
        const job = (await request.json()) as Job;
        const done = running.then(() => runner.run(job, store));
        running = done.catch(() => {});
        const result = await done.catch((error: unknown) => ({
          ok: false as const,
          reason: error instanceof Error ? error.message : String(error),
        }));

        return result.ok
          ? Response.json({ ok: true, commit: result.manifest.commit })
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
