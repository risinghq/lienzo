import { afterAll, expect, test } from "bun:test";
import { getPlatformProxy } from "wrangler";
import { handle, type Env } from "../src/worker.ts";

const platform = await getPlatformProxy<Pick<Env, "CAPTURES">>({ persist: false });
afterAll(() => platform.dispose());

const env: Env = { CAPTURES: platform.env.CAPTURES, TOKEN: "secret" };
const send = (path: string, init: RequestInit = {}, token = "secret") =>
  handle(
    new Request(`https://edge.test${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}` },
    }),
    env,
  );

const sha = "a".repeat(40);

test("a runner stores a capture and a reader gets it back, and nobody without the token gets anything", async () => {
  const png = new Uint8Array([137, 80, 78, 71, 9]);
  const put = await send("/blobs", { method: "PUT", body: png });
  const hash = await put.text();

  const manifest = { commit: sha, renderer: "r", frames: { "x@1x1": { png: hash, files: [] } } };
  const stored = await send(`/manifests/${sha}`, { method: "PUT", body: JSON.stringify(manifest) });

  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  expect(stored.status).toBe(204);
  expect(await (await send(`/manifests/${sha}`)).json()).toEqual(manifest);
  const blob = await send(`/blobs/${hash}`);
  expect(blob.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(png);

  expect((await send(`/blobs/${hash}`, {}, "wrong")).status).toBe(401);
  expect((await send(`/manifests/${sha}`, {}, "")).status).toBe(401);
});

test("the Worker refuses a manifest filed under another commit, a malformed id and an unknown path", async () => {
  const other = { commit: "b".repeat(40), renderer: "r", frames: {} };

  expect(
    (await send(`/manifests/${sha}`, { method: "PUT", body: JSON.stringify(other) })).status,
  ).toBe(400);
  expect((await send("/blobs/not-a-hash")).status).toBe(400);
  expect((await send(`/manifests/${"c".repeat(40)}`)).status).toBe(404);
  expect((await send("/elsewhere")).status).toBe(404);
});
