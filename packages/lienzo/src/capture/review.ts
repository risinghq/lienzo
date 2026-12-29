import { mkdir } from "node:fs/promises";
import path from "node:path";
import { checkOf, compare, type Check, type Comparison } from "./compare.ts";
import { mask } from "./diff.ts";
import { stateFolder } from "../project/state.ts";
import { diskStore, type Manifest, type Store } from "./manifest.ts";
import { commitOf, mergeBase } from "./refs.ts";

export type Reviewed =
  | { ok: true; page: string; comparison: Comparison; check: Check }
  | { ok: false; reason: string };

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function figure(label: string, hash: string | undefined): string {
  const body = hash ? `<img src="../blobs/${hash}.png" alt="${label}">` : "<p>none</p>";
  return `<figure><figcaption>${label}</figcaption>${body}</figure>`;
}

function section(key: string, state: string, base?: string, head?: string, diff?: string): string {
  const note = state === "changed" && !diff ? "<p>The size changed, so there is no mask.</p>" : "";
  return `<section><h2>${escape(key)} <small>${state}</small></h2>${note}<div>${figure("before", base)}${figure("after", head)}${diff ? figure("difference", diff) : ""}</div></section>`;
}

async function maskBlob(store: Store, base: string, head: string): Promise<string | undefined> {
  const [a, b] = await Promise.all([store.getBlob(base), store.getBlob(head)]);
  if (!a || !b) return undefined;

  const png = mask(a, b);
  return png && (await store.putBlob(png));
}

async function render(
  store: Store,
  base: Manifest,
  head: Manifest,
  c: Comparison,
): Promise<string> {
  const parts: string[] = [];
  for (const key of c.changed) {
    const diff = await maskBlob(store, base.frames[key]!.png, head.frames[key]!.png);
    parts.push(section(key, "changed", base.frames[key]!.png, head.frames[key]!.png, diff));
  }
  for (const key of c.added) parts.push(section(key, "added", undefined, head.frames[key]!.png));
  for (const key of c.removed) parts.push(section(key, "removed", base.frames[key]!.png));

  const title = `${c.changed.length} changed, ${c.added.length} added, ${c.removed.length} removed, ${c.unchanged.length} unchanged`;
  return `<!doctype html><meta charset="utf-8"><title>lienzo review</title><style>body{font:14px system-ui;margin:2rem}div{display:flex;gap:1rem;align-items:flex-start}img{max-width:30vw;border:1px solid #ccc}</style><h1>${title}</h1>${parts.join("")}`;
}

// Compares the capture of this checkout with the capture at its merge-base
// with `base`, and writes a static page of the differences.
export async function review(
  root: string,
  base: string,
  store: Store = diskStore(stateFolder(root)),
): Promise<Reviewed> {
  const head = await commitOf(root);
  const baseCommit = await mergeBase(root, base);
  if (!baseCommit) return { ok: false, reason: `no merge-base with ${base}` };

  const headManifest = await store.getManifest(head);
  if (!headManifest) return { ok: false, reason: `no capture of ${head}: run lienzo snap` };
  const baseManifest = await store.getManifest(baseCommit);
  if (!baseManifest) {
    return { ok: false, reason: `no capture of ${baseCommit}: run lienzo snap at that commit` };
  }

  const comparison = compare(baseManifest, headManifest);
  if ("refused" in comparison) return { ok: false, reason: comparison.refused };

  const page = path.join(stateFolder(root), "review", "index.html");
  await mkdir(path.dirname(page), { recursive: true });
  await Bun.write(page, await render(store, baseManifest, headManifest, comparison));

  return { ok: true, page, comparison, check: checkOf(comparison, page) };
}
