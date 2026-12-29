import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { checkOf, compare } from "../src/capture/compare.ts";
import {
  diskStore,
  hashOf,
  manifestPath,
  type Manifest,
  type Store,
} from "../src/capture/manifest.ts";
import { git } from "../src/capture/refs.ts";
import { review } from "../src/capture/review.ts";
import { stateFolder } from "../src/project/state.ts";

const roots: string[] = [];
afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true });
});

function png(width: number, height: number, red: number): Uint8Array {
  const image = new PNG({ width, height });
  for (let i = 0; i < image.data.length; i += 4) image.data.set([red, 0, 0, 255], i);
  return PNG.sync.write(image);
}

const manifest = (
  commit: string,
  frames: Record<string, string>,
  renderer = "chrome-1",
): Manifest => ({
  commit,
  renderer,
  frames: Object.fromEntries(Object.entries(frames).map(([k, v]) => [k, { png: v, files: [] }])),
});

test("compare sorts frames into changed, added, removed and unchanged, and refuses two renderers", () => {
  const base = manifest("a", { "x@1x1": "1", "y@1x1": "2", "z@1x1": "3" });
  const head = manifest("b", { "x@1x1": "1", "y@1x1": "9", "w@1x1": "4" });

  expect(compare(base, head)).toEqual({
    unchanged: ["x@1x1"],
    changed: ["y@1x1"],
    added: ["w@1x1"],
    removed: ["z@1x1"],
  });
  expect(compare(base, { ...head, renderer: "chrome-2" })).toHaveProperty("refused");
});

test("a check passes with no changes and is neutral, never failing, with some", () => {
  const none = { changed: [], added: [], removed: [], unchanged: ["x"] };

  expect(checkOf(none).conclusion).toBe("success");
  expect(checkOf({ ...none, changed: ["x"] })).toMatchObject({
    conclusion: "neutral",
    title: "1 frame changed",
  });
});

test("review compares a branch with its merge-base and writes a page with a mask", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "review-"));
  roots.push(root);
  await mkdir(root, { recursive: true });
  await git(root, "init", "-q", "-b", "main");
  await git(
    root,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "base",
  );
  const baseCommit = await git(root, "rev-parse", "HEAD");
  await git(root, "checkout", "-q", "-b", "topic");
  await git(
    root,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "head",
  );
  const headCommit = await git(root, "rev-parse", "HEAD");

  const store = diskStore(stateFolder(root));
  const before = await store.putBlob(png(4, 4, 10));
  const after = await store.putBlob(png(4, 4, 200));
  await store.putManifest(manifest(baseCommit, { "home@4x4": before }));
  await store.putManifest(manifest(headCommit, { "home@4x4": after }));

  const reviewed = await review(root, "main");

  expect(reviewed.ok).toBe(true);
  if (!reviewed.ok) return;
  expect(reviewed.comparison.changed).toEqual(["home@4x4"]);
  const html = await Bun.file(reviewed.page).text();
  expect(html).toContain(`../blobs/${before}.png`);
  expect(html).toContain("difference");
});

test("review without a capture at the merge-base says which commit to snap", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "review-"));
  roots.push(root);
  await git(root, "init", "-q", "-b", "main");
  await git(
    root,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "base",
  );
  await git(root, "branch", "topic");
  await git(root, "checkout", "-q", "topic");
  await git(
    root,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "head",
  );
  const head = await git(root, "rev-parse", "HEAD");
  await diskStore(stateFolder(root)).putManifest(manifest(head, {}));

  const reviewed = await review(root, "main");

  expect(reviewed).toEqual({ ok: false, reason: expect.stringContaining("lienzo snap") });
});

function memoryStore(): Store {
  const blobs = new Map<string, Uint8Array>();
  const manifests = new Map<string, Manifest>();

  return {
    async putBlob(bytes) {
      const hash = hashOf(bytes);
      blobs.set(hash, bytes);
      return hash;
    },
    getBlob: async (hash) => blobs.get(hash),
    putManifest: async (m) => void manifests.set(m.commit, m),
    getManifest: async (commit) => manifests.get(commit),
  };
}

test("review reads captures from the store it is given, not the project's folder", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "review-"));
  roots.push(root);
  const commit = ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty"];
  await git(root, "init", "-q", "-b", "main");
  await git(root, ...commit, "-m", "base");
  const base = await git(root, "rev-parse", "HEAD");
  await git(root, "checkout", "-q", "-b", "topic");
  await git(root, ...commit, "-m", "head");
  const head = await git(root, "rev-parse", "HEAD");

  const store = memoryStore();
  const before = await store.putBlob(png(4, 4, 10));
  const after = await store.putBlob(png(4, 4, 200));
  await store.putManifest(manifest(base, { "home@4x4": before }));
  await store.putManifest(manifest(head, { "home@4x4": after }));

  const reviewed = await review(root, "main", store);

  expect(reviewed.ok).toBe(true);
  if (!reviewed.ok) return;
  expect(reviewed.comparison.changed).toEqual(["home@4x4"]);
  expect(await Bun.file(manifestPath(stateFolder(root), head)).exists()).toBe(false);
});
