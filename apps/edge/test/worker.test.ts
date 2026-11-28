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

  expect((await send("/blobs", { method: "PUT", body: png }, "wrong")).status).toBe(401);
  expect((await send(`/manifests/${sha}`, {}, "")).status).toBe(401);
  expect((await send(`/blobs/${hash}`, {}, "wrong")).status).toBe(200);
});

test("the review page shows what the head capture changed against the base, and refuses two renderers", async () => {
  const [before, after] = ["d", "e"].map((c) => c.repeat(40));
  const frame = (png: string) => ({ "home@1x1": { png, files: [] } });
  const put = (m: object) =>
    send(`/manifests/${(m as { commit: string }).commit}`, {
      method: "PUT",
      body: JSON.stringify(m),
    });
  await put({ commit: before, renderer: "r", frames: frame("1".repeat(64)) });
  await put({ commit: after, renderer: "r", frames: frame("2".repeat(64)) });
  const elsewhere = "f".repeat(40);
  await put({ commit: elsewhere, renderer: "other", frames: frame("2".repeat(64)) });

  const page = await send(`/review/${before}/${after}`);
  const html = await page.text();

  expect(page.headers.get("content-type")).toContain("text/html");
  expect(html).toContain("home@1x1");
  expect(html).toContain(`/blobs/${"1".repeat(64)}`);
  expect(html).toContain(`/blobs/${"2".repeat(64)}`);
  expect((await send(`/review/${before}/${elsewhere}`)).status).toBe(409);
  expect((await send(`/review/${before}/${"9".repeat(40)}`)).status).toBe(404);
  expect((await send(`/review/${before}/${after}`, {}, "wrong")).status).toBe(401);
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
