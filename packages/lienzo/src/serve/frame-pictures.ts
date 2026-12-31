// Pictures of the pages on a canvas, for the frames that do not run live. Each
// canvas says which views it shows, and hears of each one drawn. The pictures
// can all be drawn again, so nothing here has to survive.
import { createHash } from "node:crypto";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { sharedContext, type Shared, type SignedIn } from "../media/chrome.ts";
import { drawView } from "../media/screenshot.ts";
import { differing, snapshot } from "../project/snapshot.ts";
import { stateFolder } from "../project/state.ts";
import type { FramePicture, PageView } from "../protocol.ts";
import { followProject } from "./changes.ts";

// How many pages load at once. Each keeps about one processor busy, and one is
// left for the canvas that the person moves meanwhile.
const LANES = Math.min(4, Math.max(2, os.availableParallelism() - 1));

// How long the project stays quiet before the pages are drawn again that a
// change may reach, for one in a file that no page is known to use.
const REST_MS = 5_000;

// A page also shows what no file holds, such as rows of a database. A picture
// older than this is drawn again when a canvas next asks for it.
const FRESH_MS = 60 * 60_000;

// How long a picture is kept that nobody asked for.
const KEPT_MS = 14 * 24 * 60 * 60_000;

const KEY = /^[0-9a-f]{32}$/;

// The developer's pages may show what only they can see, so their pictures are
// never given to a guest, who has a set of their own.
export type Who = "developer" | "guest";

// Who looks at the pages: where they reach the site, and as whom they are
// signed in to it.
export type Visitor = { who: Who; site: string; signedIn: SignedIn };

type Wanted = { key: string; who: Who; url: string; view: PageView };
type Shown = { visitor: Visitor; wanted: Wanted[] };

// `tree` names the project's files as they were when the drawing began, and
// `uses` the paths the page asked the server for and the files it was made of.
type Kept = { version: string; tree: string; uses: string[]; drawnAt: number };

type Heard = {
  drawn(canvas: string, picture: FramePicture): void;
  // No picture can be drawn on this machine, for want of a Chrome.
  refused(canvas: string): void;
};

const hashOf = (value: string | Uint8Array, length: number) =>
  createHash("sha256").update(value).digest("hex").slice(0, length);

const keyOf = ({ path, width, height, theme, shows, data, flow }: PageView, who: Who) =>
  hashOf(JSON.stringify([who, path, width, height, theme, shows, data, flow]), 32);

// A server's root can be a folder of the project or hold it, so either path may
// be the longer one.
const isUse = (use: string, file: string) => use.endsWith(`/${file}`) || `/${file}`.endsWith(use);

const isUsedIn = ({ uses }: Kept, file: string) => uses.some((use) => isUse(use, file));

// Written beside and then renamed, since a browser may be reading the old one.
async function write(file: string, content: string | Uint8Array) {
  await Bun.write(`${file}.new`, content);
  await rename(`${file}.new`, file);
}

export function framePictures(root: string, heard: Heard) {
  const folder = path.join(stateFolder(root), "frames");
  const canvases = new Map<string, Shown>();
  const kept = new Map<string, Kept>();
  const contexts = new Map<string, Promise<Shared>>();

  // Being drawn now, touched by the last changes, and the tree in which a view
  // could not be drawn.
  const drawing = new Set<string>();
  const urgent = new Set<string>();
  const failed = new Map<string, string>();

  // The project's files now. Outside a repository each change is a new name.
  let tree: string | undefined;
  let changedAt = -Infinity;
  let stopFollowing: (() => void) | undefined;
  let following: Promise<void> | undefined;
  let resting: ReturnType<typeof setTimeout> | undefined;

  const treeNow = async () =>
    (await snapshot(root).catch(() => undefined)) ?? `untracked-${crypto.randomUUID()}`;

  // The files that differ between two trees, or undefined when one is unknown.
  const filesBetween = (from: string, to: string) =>
    differing(root, from, to).then(
      (found) => found.map(({ file }) => file),
      () => undefined,
    );

  // Decides which pictures of older files still hold. One whose page uses a
  // changed file is drawn again first. When every changed file is one that some
  // page is known to use, the pages that do not use it stand as they are. A
  // file that no page is known to use, such as one only the server reads, may
  // reach any of them, so all are left to be drawn again.
  async function judge() {
    const now = tree;
    if (now === undefined) return;

    const older = [...kept].filter(([, picture]) => picture.tree !== now);
    const trees = [...new Set(older.map(([, picture]) => picture.tree))];
    const changes = new Map(
      await Promise.all(trees.map(async (from) => [from, await filesBetween(from, now)] as const)),
    );
    // The change after this one is judged by itself.
    if (tree !== now) return;

    const pictures = [...kept.values()];
    const isKnown = (file: string) => pictures.some((picture) => isUsedIn(picture, file));

    for (const [key, picture] of older) {
      if (kept.get(key) !== picture) continue;

      const files = changes.get(picture.tree);
      if (files?.some((file) => isUsedIn(picture, file))) urgent.add(key);
      else if (files?.every(isKnown)) kept.set(key, { ...picture, tree: now });
    }
  }

  async function onChange() {
    const next = await treeNow();
    if (next === tree || !stopFollowing) return;

    tree = next;
    changedAt = performance.now();
    await judge();

    draw();
  }

  async function follow() {
    stopFollowing = followProject(root, () => void onChange());
    const now = await treeNow();
    // Every canvas may have closed meanwhile.
    if (canvases.size > 0) tree ??= now;
  }

  const fileFor = (who: Who, key: string, kind: "png" | "json") =>
    path.join(folder, who, `${key}.${kind}`);

  async function readKept({ who, key }: Wanted) {
    if (kept.has(key)) return;

    const found = await Bun.file(fileFor(who, key, "json"))
      .json()
      .catch(() => undefined);
    if (found && !kept.has(key)) kept.set(key, found as Kept);
  }

  async function dropOld() {
    const names = await readdir(folder, { recursive: true }).catch(() => []);
    for (const name of names) {
      const file = path.join(folder, name);
      const found = await stat(file).catch(() => undefined);
      const isOld = found?.isFile() && Date.now() - found.mtimeMs > KEPT_MS;
      if (isOld) await rm(file, { force: true });
    }
  }
  const cleaned = dropOld();

  function isDue({ key }: Wanted): boolean {
    if (drawing.has(key) || failed.get(key) === tree) return false;
    const picture = kept.get(key);

    return picture?.tree !== tree || Date.now() - picture!.drawnAt > FRESH_MS;
  }

  // What to draw next: a view with no picture, then one the last changes touch,
  // then any other once the project rests.
  function next(): { canvas: string; one: Wanted } | undefined {
    const due = [...canvases].flatMap(([canvas, { wanted }]) =>
      wanted.filter(isDue).map((one) => ({ canvas, one })),
    );
    const first =
      due.find(({ one }) => !kept.has(one.key)) ?? due.find(({ one }) => urgent.has(one.key));
    if (first || due.length === 0) return first;

    const rest = changedAt + REST_MS - performance.now();
    if (rest <= 0) return due[0];

    clearTimeout(resting);
    resting = setTimeout(draw, rest).unref();
    return undefined;
  }

  function contextOf({ site, signedIn }: Visitor): Promise<Shared> {
    const id = JSON.stringify([site, signedIn]);
    const open = contexts.get(id) ?? sharedContext(site, signedIn);
    contexts.set(id, open);

    return open;
  }

  function closeContexts() {
    for (const open of contexts.values()) void open.then(({ close }) => close()).catch(() => {});
    contexts.clear();
  }

  async function keep({ who, key }: Wanted, from: string, png: Uint8Array, uses: string[]) {
    const now: Kept = { version: hashOf(png, 16), tree: from, uses, drawnAt: Date.now() };
    const before = kept.get(key)?.version;

    await mkdir(path.join(folder, who), { recursive: true, mode: 0o700 });
    await write(fileFor(who, key, "png"), png);
    await write(fileFor(who, key, "json"), JSON.stringify(now));
    kept.set(key, now);

    if (now.version !== before) tell(key, now.version);
    // A file changed while it was drawn.
    if (from !== tree) await judge();
  }

  function tell(key: string, version: string | null) {
    for (const [canvas, { wanted }] of canvases) {
      if (wanted.some((one) => one.key === key)) heard.drawn(canvas, { key, version });
    }
  }

  function refuse() {
    for (const canvas of canvases.keys()) heard.refused(canvas);
    canvases.clear();
    stop();
  }

  async function drawOne(canvas: string, one: Wanted) {
    const { key, url, view } = one;
    const from = tree!;
    urgent.delete(key);

    const context = await contextOf(canvases.get(canvas)!.visitor).catch(() => undefined);
    if (!context) return refuse();

    try {
      const { png, uses } = await context.withPage(view, (page) => drawView(page, url, view));
      await keep(one, from, png, uses);
    } catch {
      // The next one opens a new Chrome when this one has died.
      if (!context.isOpen()) contexts.clear();
      failed.set(key, from);
      if (!kept.has(key)) tell(key, null);
    }
  }

  function draw() {
    while (tree !== undefined && drawing.size < LANES) {
      const found = next();
      if (!found) break;

      const { key } = found.one;
      drawing.add(key);
      void drawOne(found.canvas, found.one).finally(() => {
        drawing.delete(key);
        draw();
      });
    }

    if (drawing.size === 0) closeContexts();
  }

  function stop() {
    stopFollowing?.();
    stopFollowing = undefined;
    following = undefined;
    // Changes made from here on go unseen.
    tree = undefined;
    clearTimeout(resting);
  }

  // Takes the views a canvas shows now, the ones to draw first ahead, in place
  // of those it showed before. Returns the picture kept of each.
  async function show(canvas: string, visitor: Visitor, views: PageView[]) {
    const wanted = views.map((view) => ({
      key: keyOf(view, visitor.who),
      who: visitor.who,
      url: new URL(view.path, visitor.site).href,
      view,
    }));
    if (wanted.length === 0) {
      leave(canvas);
      return [];
    }

    canvases.set(canvas, { visitor, wanted });
    await cleaned;
    await Promise.all(wanted.map(readKept));
    await (following ??= follow());
    await judge();
    // One that failed is not drawn again until a file changes.
    for (const { key } of wanted) {
      const hasFailed = failed.has(key) && failed.get(key) === tree;
      if (hasFailed && !kept.has(key)) heard.drawn(canvas, { key, version: null });
    }
    draw();

    return wanted.map(({ key }): FramePicture => ({
      key,
      version: kept.get(key)?.version ?? null,
    }));
  }

  function leave(canvas: string) {
    if (canvases.delete(canvas) && canvases.size === 0) stop();
  }

  const fileOf = (who: Who, key: string) => (KEY.test(key) ? fileFor(who, key, "png") : undefined);

  return { show, leave, fileOf };
}
