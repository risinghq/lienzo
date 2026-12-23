import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { git } from "../src/capture/refs.ts";
import { MIRROR_PATH } from "../src/mirror/transport.ts";
import { sessionServer } from "../src/session/session.ts";

const work = await mkdtemp(path.join(os.tmpdir(), "lienzo-watchers-"));

const asked: string[] = [];
const page = (text: string) =>
  new Response(`<!doctype html><p>${text}</p>`, { headers: { "content-type": "text/html" } });
const site = Bun.serve({ port: 0, fetch: () => page("the project") });
const neighbour = Bun.serve({
  port: 0,
  fetch(request) {
    asked.push(request.url);

    return page("a private server");
  },
});
const server = sessionServer(
  async () => ({ site: site.url.origin, canvas: "/__lienzo/", close: async () => {} }),
  path.join(work, "clones"),
  0,
);

beforeAll(async () => {
  const origin = path.join(work, "origin");
  await Bun.write(path.join(origin, "a.txt"), "one");
  await git(origin, "init", "-q", "-b", "main");
  await git(origin, "add", "-A");
  await git(origin, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");
  const sha = await git(origin, "rev-parse", "HEAD");
  const started = await fetch(new URL("/start", server.url), {
    method: "POST",
    body: JSON.stringify({ repo: origin, sha }),
  });
  if (!started.ok) throw new Error(await started.text());
});

afterAll(async () => {
  await fetch(new URL("/dismiss", server.url), { method: "POST" });
  await Promise.all([server.stop(true), site.stop(true), neighbour.stop(true)]);
  await rm(work, { recursive: true, force: true });
});

function watch(frame: string) {
  const url = new URL(MIRROR_PATH, server.url);
  url.protocol = "ws:";
  url.searchParams.set("frame", frame);
  const socket = new WebSocket(url);
  const shown = new Promise<string>((resolve) => {
    socket.addEventListener("message", ({ data }) => resolve(String(data)), { once: true });
  });
  const closed = new Promise<void>((resolve) => {
    socket.addEventListener("close", () => resolve(), { once: true });
  });

  return { shown, closed };
}

test("a session sends every viewer of a frame its page, until their links are revoked", async () => {
  const viewers = [watch("800x600:/"), watch("800x600:/")];

  for (const viewer of viewers) expect(await viewer.shown).toContain("the project");

  await fetch(new URL("/dismiss", server.url), { method: "POST" });
  await Promise.all(viewers.map((viewer) => viewer.closed));
}, 30_000);

test("a viewer cannot name a page of another server", async () => {
  watch(`800x600://127.0.0.1:${neighbour.port}/`);
  // The frame after it opens in the same browser, so the first had its turn.
  await watch("640x480:/").shown;

  expect(asked).toEqual([]);
}, 30_000);
