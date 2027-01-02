import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { git } from "../src/capture/refs.ts";
import { run } from "../src/commands/registry.ts";
import { loadProject } from "../src/project/project.ts";
import { loadConfig } from "../src/project/settings.ts";
import { sessionServer } from "../src/session/session.ts";

const scratch = await mkdtemp(path.join(os.tmpdir(), "lienzo-session-"));
afterAll(() => rm(scratch, { recursive: true, force: true }));

// A repository of the files, with one commit.
async function committed(
  name: string,
  files: Record<string, string>,
): Promise<{ origin: string; sha: string }> {
  const origin = path.join(scratch, name);
  for (const [file, text] of Object.entries(files)) await Bun.write(path.join(origin, file), text);
  await git(origin, "init", "-q", "-b", "main");
  await git(origin, "add", "-A");
  await git(origin, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");

  return { origin, sha: await git(origin, "rev-parse", "HEAD") };
}

// A session server whose dev server is a stand-in that writes `setup` as it
// starts. `opened` lists the folders it was started in.
function serve(name: string, setup: Record<string, string> = {}) {
  const opened: string[] = [];
  const server = sessionServer(
    async (dir, report) => {
      opened.push(dir);
      for (const [file, text] of Object.entries(setup)) await Bun.write(path.join(dir, file), text);
      report("serve");
      return { site: "http://127.0.0.1:1", canvas: "/__lienzo/", close: async () => {} };
    },
    path.join(scratch, name),
    0,
  );
  const call = (route: string, body?: unknown) =>
    fetch(new URL(route, server.url), body ? { method: "POST", body: JSON.stringify(body) } : {});

  return { opened, call, stop: () => server.stop(true) };
}

test("a session clones the commit, opens the dev server in the clone, and lists what edits wrote", async () => {
  const { origin, sha } = await committed("origin", { "a.txt": "one", "old.txt": "old" });
  const { opened, call, stop } = serve("work");

  try {
    expect((await call("/changed")).status).toBe(409);
    expect(await (await call("/step")).json()).toEqual({ step: null });
    expect(await (await call("/start", { repo: "/nowhere", sha })).json()).toMatchObject({
      ok: false,
    });

    // A page that reloads asks again: both get the one canvas.
    const starts = await Promise.all([
      call("/start", { repo: origin, sha }),
      call("/start", { repo: origin, sha }),
    ]);
    for (const started of starts) {
      expect(await started.json()).toEqual({ ok: true, canvas: "/__lienzo/" });
    }
    expect(opened).toHaveLength(1);
    expect(await (await call("/step")).json()).toEqual({ step: "serve" });
    const timed = { at: expect.any(Number), ms: expect.any(Number) };
    expect(await (await call("/trace")).json()).toEqual({
      steps: [
        { name: "clone", ...timed },
        { name: "serve", ...timed },
      ],
      entries: [],
    });
    expect((await call("/start", { repo: origin, sha: "b".repeat(40) })).status).toBe(409);

    // A changed, a new, a binary and a deleted file all reach the proposal.
    await Bun.write(path.join(opened[0]!, "a.txt"), "two");
    await Bun.write(path.join(opened[0]!, "app/[id]/b.txt"), "new");
    await Bun.write(path.join(opened[0]!, "dot.png"), new Uint8Array([0x89, 0x50, 0xff]));
    await rm(path.join(opened[0]!, "old.txt"));
    expect(await (await call("/changed")).json()).toEqual({
      ok: true,
      repo: origin,
      sha,
      changed: [
        { path: "a.txt", content: "two" },
        { path: "app/[id]/b.txt", content: "new" },
        { path: "dot.png", content: "iVD/", encoding: "base64" },
        { path: "old.txt", content: null },
      ],
    });
  } finally {
    await stop();
  }
}, 15_000);

test("a session starts from the changes an earlier one left, and does not count what its setup wrote", async () => {
  const files = { "a.txt": "one", "old.txt": "old", "bun.lock": "v1" };
  const { origin, sha } = await committed("draft-origin", files);
  const { opened, call, stop } = serve("work-draft", { "bun.lock": "v2" });
  const changed = [
    { path: "a.txt", content: "two" },
    { path: "app/dot.png", content: "iVD/", encoding: "base64" },
    { path: "old.txt", content: null },
  ];
  const listed = async () =>
    ((await (await call("/changed")).json()) as { changed: unknown }).changed;

  try {
    await call("/start", { repo: origin, sha, changed });
    const dir = opened[0]!;
    expect(await Bun.file(path.join(dir, "a.txt")).text()).toBe("two");
    expect(await Bun.file(path.join(dir, "old.txt")).exists()).toBe(false);
    expect(await listed()).toEqual(changed);

    // An edit of a file the setup wrote is the person's.
    await Bun.write(path.join(dir, "bun.lock"), "v3");
    expect(await listed()).toContainEqual({ path: "bun.lock", content: "v3" });
  } finally {
    await stop();
  }
});

test("a session keeps the project's stored settings out of its changes, and reports a frame saved in it", async () => {
  const { origin, sha } = await committed("folder-origin", { "web/a.txt": "one" });
  const { opened, call, stop } = serve("work-folder");
  const config = { dev: "start", frames: [{ id: "home", path: "/" }] };

  try {
    await call("/start", { repo: origin, sha, root: "web", config });
    const project = opened[0]!;
    expect(project.endsWith("/web")).toBe(true);
    expect((await loadConfig(project)).dev).toBe("start");

    await run(await loadProject(project), "frame.add", { id: "b", path: "/b", steps: "[]" });

    expect(await (await call("/settings")).json()).toEqual({
      ok: true,
      settings: { dev: "start", frames: [...config.frames, { id: "b", path: "/b", steps: [] }] },
    });
    expect(await (await call("/changed")).json()).toMatchObject({ changed: [] });
  } finally {
    await stop();
  }
}, 15_000);

test("a lienzo.json the repository commits wins over the stored settings", async () => {
  const { origin, sha } = await committed("own-origin", { "lienzo.json": '{"dev":"site"}' });
  const { opened, call, stop } = serve("work-own");

  try {
    await call("/start", { repo: origin, sha, config: { dev: "start" } });

    expect((await loadConfig(opened[0]!)).dev).toBe("site");
    expect(await (await call("/settings")).json()).toEqual({ ok: true, settings: null });
  } finally {
    await stop();
  }
}, 15_000);
