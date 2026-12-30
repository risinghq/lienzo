import { afterAll, expect, test } from "bun:test";
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { git } from "../src/capture/refs.ts";
import type { Manifest, Store } from "../src/capture/manifest.ts";
import { hashOf } from "../src/capture/manifest.ts";
import { localRunner } from "../src/job/job.ts";
import { repo } from "./canvas.ts";

const folders: string[] = [];
afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true });
});

function memoryStore(): Store & { manifests: Manifest[] } {
  const blobs = new Map<string, Uint8Array>();
  const manifests: Manifest[] = [];

  return {
    manifests,
    async putBlob(bytes) {
      const hash = hashOf(bytes);
      blobs.set(hash, bytes);
      return hash;
    },
    getBlob: async (hash) => blobs.get(hash),
    putManifest: async (manifest) => void manifests.push(manifest),
    getManifest: async (commit) => manifests.find((m) => m.commit === commit),
  };
}

const FRAMES = { frames: [{ id: "home", path: "/", width: 300, height: 200 }] };

// A committed project inside the repo, so a clone made beside it resolves the
// repo's node_modules.
async function committedReact(
  root = "",
  config: object | null = FRAMES,
): Promise<{ origin: string; work: string; sha: string }> {
  const base = path.join(repo, ".tmp", `job-${process.pid}-${folders.length}`);
  const origin = path.join(base, "origin");
  const project = path.join(origin, root);
  await mkdir(project, { recursive: true });
  await cp(path.join(repo, "fixture", "react"), project, { recursive: true });
  if (config) await Bun.write(path.join(project, "lienzo.json"), JSON.stringify(config));
  await Bun.write(
    path.join(project, "src", "main.tsx"),
    `import { createRoot } from "react-dom/client";
createRoot(document.getElementById("root")!).render(
  <p>before</p>,
);`,
  );
  folders.push(base);

  await git(origin, "init", "-q", "-b", "main");
  await git(origin, "add", "-A");
  await git(origin, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");

  return { origin, work: path.join(base, "work"), sha: await git(origin, "rev-parse", "HEAD") };
}

test("a job captures its commit, and a step changes the capture and files it under a commit of its own", async () => {
  const { origin, work, sha } = await committedReact();
  const runner = localRunner({ work, install: async () => {} });
  const store = memoryStore();
  const step = { name: "text.set", params: { at: "src/main.tsx:3:3", text: "after" } };

  const plain = await runner.run({ repo: origin, sha }, store);
  const edited = await runner.run({ repo: origin, sha, steps: [step] }, store);
  const again = await runner.run({ repo: origin, sha, steps: [step] }, memoryStore());

  expect(plain).toMatchObject({ ok: true });
  expect(edited).toMatchObject({ ok: true });
  if (!plain.ok || !edited.ok || !again.ok)
    throw new Error(JSON.stringify({ plain, edited, again }));
  expect(plain.manifest.commit).toBe(sha);
  expect(edited.manifest.commit).not.toBe(sha);
  expect(edited.manifest.frames["home@300x200"]!.png).not.toBe(
    plain.manifest.frames["home@300x200"]!.png,
  );
  expect(again.manifest).toEqual(edited.manifest);
  expect(plain.changed).toEqual([]);
  expect(edited.changed).toEqual([
    { path: "src/main.tsx", content: expect.stringContaining("after") },
  ]);
  expect(store.manifests.map((m) => m.commit)).toEqual([sha, edited.manifest.commit]);
  expect(await readdir(work)).toEqual([]);
}, 120_000);

test("a project in a folder that commits no settings is captured with the ones the job carries", async () => {
  const { origin, work, sha } = await committedReact("apps/web", null);
  const runner = localRunner({ work, install: async () => {} });
  const config = { frames: [{ id: "small", path: "/", width: 320, height: 240 }] };

  const done = await runner.run({ repo: origin, sha, root: "apps/web", config }, memoryStore());

  expect(done).toMatchObject({ ok: true, manifest: { commit: sha } });
  expect(done.ok && Object.keys(done.manifest.frames)).toEqual(["small@320x240"]);
}, 60_000);

test("a step that is refused fails the job and names the step", async () => {
  const { origin, work, sha } = await committedReact();
  const runner = localRunner({ work, install: async () => {} });
  const step = { name: "text.set", params: { at: "src/main.tsx:99:1", text: "x" } };

  const done = await runner.run({ repo: origin, sha, steps: [step] }, memoryStore());

  expect(done).toEqual({ ok: false, reason: expect.stringContaining("step text.set") });
}, 60_000);
