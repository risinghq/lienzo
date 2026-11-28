import type { Manifest } from "lienzo/capture/store";
import { r2Store } from "./r2store.ts";

export type Env = {
  CAPTURES: R2Bucket;

  // The bearer token every request carries. A Worker secret, never in the repo.
  TOKEN: string;
};

const HASH = /^[0-9a-f]{64}$/;
const COMMIT = /^(?:[0-9a-f]{40}|working)$/;

function authorized(request: Request, token: string): boolean {
  const given = request.headers.get("authorization") ?? "";
  const wanted = `Bearer ${token}`;
  if (token === "" || given.length !== wanted.length) return false;

  let difference = 0;
  for (let index = 0; index < wanted.length; index++) {
    difference |= given.charCodeAt(index) ^ wanted.charCodeAt(index);
  }

  return difference === 0;
}

const refuse = (status: number, message: string) => new Response(message, { status });

// PUT /blobs            body: PNG bytes       -> its hash
// GET /blobs/<hash>                           -> the PNG
// PUT /manifests/<sha>  body: Manifest JSON
// GET /manifests/<sha>                        -> the Manifest JSON
export async function handle(request: Request, env: Env): Promise<Response> {
  if (!authorized(request, env.TOKEN)) return refuse(401, "unauthorized");

  const store = r2Store(env.CAPTURES);
  const [, kind, id] = new URL(request.url).pathname.split("/");

  if (kind === "blobs" && request.method === "PUT" && id === undefined) {
    return new Response(await store.putBlob(new Uint8Array(await request.arrayBuffer())));
  }

  if (kind === "blobs" && request.method === "GET" && id !== undefined) {
    if (!HASH.test(id)) return refuse(400, "not a hash");
    const bytes = await store.getBlob(id);

    return bytes
      ? new Response(bytes, {
          headers: {
            "content-type": "image/png",
            "cache-control": "private, max-age=31536000, immutable",
          },
        })
      : refuse(404, "no such blob");
  }

  if (kind === "manifests" && id !== undefined && COMMIT.test(id)) {
    if (request.method === "PUT") {
      const manifest = (await request.json()) as Manifest;
      if (manifest.commit !== id) return refuse(400, "the manifest names another commit");
      await store.putManifest(manifest);

      return new Response(null, { status: 204 });
    }

    if (request.method === "GET") {
      const manifest = await store.getManifest(id);

      return manifest ? Response.json(manifest) : refuse(404, "no such manifest");
    }
  }

  return refuse(404, "not found");
}

export default { fetch: handle } satisfies ExportedHandler<Env>;
