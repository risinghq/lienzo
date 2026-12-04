import { afterAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { diskStore } from "../src/capture/manifest.ts";
import type { Runner } from "../src/job/job.ts";
import { jobServer } from "../src/job/server.ts";

const root = path.join(os.tmpdir(), `lienzo-job-server-${process.pid}`);
afterAll(() => rm(root, { recursive: true, force: true }));

// A runner that files one capture, refuses one repository and throws on another.
const runner: Runner = {
  async run(job, store) {
    if (job.repo === "refused") return { ok: false, reason: "no such step" };
    if (job.repo === "broken") throw new Error("clone failed");

    const png = await store.putBlob(new Uint8Array([1, 2, 3]));
    const manifest = { commit: job.sha, renderer: "r", frames: { "a@1x1": { png, files: [] } } };
    await store.putManifest(manifest);

    return { ok: true, manifest, changed: [] };
  },
};

test("a job runs over HTTP and its capture is read back; a refused or failed job is a 422 with its reason", async () => {
  const server = jobServer(runner, diskStore(root), 0);
  const post = (repo: string) =>
    fetch(new URL("/run", server.url), {
      method: "POST",
      body: JSON.stringify({ repo, sha: "a".repeat(40) }),
    });

  try {
    const ok = await post("fine");
    const { commit } = (await ok.json()) as { commit: string };
    const manifest = (await (await fetch(new URL(`/manifests/${commit}`, server.url))).json()) as {
      frames: Record<string, { png: string }>;
    };
    const blob = await fetch(new URL(`/blobs/${manifest.frames["a@1x1"]!.png}`, server.url));

    expect(ok.status).toBe(200);
    expect(commit).toBe("a".repeat(40));
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect((await fetch(new URL("/manifests/missing", server.url))).status).toBe(404);

    const refused = await post("refused");
    const broken = await post("broken");
    expect([refused.status, await refused.json()]).toEqual([
      422,
      { ok: false, reason: "no such step" },
    ]);
    expect([broken.status, await broken.json()]).toEqual([
      422,
      { ok: false, reason: "clone failed" },
    ]);
  } finally {
    await server.stop(true);
  }
});

test("a token clones a private repository, and no failure carries it out", async () => {
  const seen: string[] = [];
  const echoing: Runner = {
    async run(job) {
      seen.push(job.repo);
      throw new Error(`fatal: unable to access '${job.repo}'`);
    },
  };
  const server = jobServer(echoing, diskStore(root), 0);

  try {
    const answer = await fetch(new URL("/run", server.url), {
      method: "POST",
      body: JSON.stringify({ repo: "https://github.com/a/b", sha: "a".repeat(40), token: "ghs_x" }),
    });

    expect(seen).toEqual(["https://x-access-token:ghs_x@github.com/a/b"]);
    expect(await answer.json()).toEqual({
      ok: false,
      reason: "fatal: unable to access 'https://x-access-token:***@github.com/a/b'",
    });
  } finally {
    await server.stop(true);
  }
});

test("a job past its limit is refused, and then the server exits so its container stops", async () => {
  const hung: Runner = { run: () => new Promise(() => {}) };
  let exited = false;
  const server = jobServer(hung, diskStore(root), 0, { limit: 60, exit: () => (exited = true) });

  try {
    const answer = await fetch(new URL("/run", server.url), {
      method: "POST",
      body: JSON.stringify({ repo: "fine", sha: "a".repeat(40) }),
    });

    expect(answer.status).toBe(422);
    expect(await answer.json()).toEqual({
      ok: false,
      reason: expect.stringContaining("the job ran past"),
    });
    expect(exited).toBe(false);
    await Bun.sleep(1100);
    expect(exited).toBe(true);
  } finally {
    await server.stop(true);
  }
});
