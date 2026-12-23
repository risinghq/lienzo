import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { git } from "../src/capture/refs.ts";
import { sessionServer } from "../src/session/session.ts";

const scratch = await mkdtemp(path.join(os.tmpdir(), "lienzo-session-"));
afterAll(() => rm(scratch, { recursive: true, force: true }));

async function committed(): Promise<{ origin: string; sha: string }> {
  const origin = path.join(scratch, "origin");
  await mkdir(origin);
  await Bun.write(path.join(origin, "a.txt"), "one");
  await git(origin, "init", "-q", "-b", "main");
  await git(origin, "add", "-A");
  await git(origin, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");

  return { origin, sha: await git(origin, "rev-parse", "HEAD") };
}

test("a session clones the commit, opens the dev server in the clone, and lists what edits wrote", async () => {
  const { origin, sha } = await committed();
  const opened: string[] = [];
  const server = sessionServer(
    async (dir) => {
      opened.push(dir);
      return { site: "http://127.0.0.1:1", canvas: "/__lienzo/", close: async () => {} };
    },
    path.join(scratch, "work"),
    0,
  );
  const call = (route: string, body?: unknown) =>
    fetch(new URL(route, server.url), body ? { method: "POST", body: JSON.stringify(body) } : {});

  try {
    expect((await call("/changed")).status).toBe(409);
    expect(await (await call("/start", { repo: "/nowhere", sha })).json()).toMatchObject({
      ok: false,
    });

    const started = await call("/start", { repo: origin, sha });
    expect(await started.json()).toEqual({ ok: true, canvas: "/__lienzo/" });
    expect(await (await call("/changed")).json()).toEqual({
      ok: true,
      repo: origin,
      sha,
      changed: [],
    });

    // An edit to a tracked file and a new file both reach the proposal.
    await Bun.write(path.join(opened[0]!, "a.txt"), "two");
    await Bun.write(path.join(opened[0]!, "b.txt"), "new");
    expect(await (await call("/changed")).json()).toEqual({
      ok: true,
      repo: origin,
      sha,
      changed: [
        { path: "a.txt", content: "two" },
        { path: "b.txt", content: "new" },
      ],
    });
    expect((await call("/start", { repo: origin, sha })).status).toBe(409);
  } finally {
    await server.stop(true);
  }
});

test("a session opens the project's folder, seeds its stored config, and reports the config only once an edit changes it", async () => {
  const origin = path.join(scratch, "folder-origin");
  await mkdir(path.join(origin, "web"), { recursive: true });
  await Bun.write(path.join(origin, "web/a.txt"), "one");
  await git(origin, "init", "-q", "-b", "main");
  await git(origin, "add", "-A");
  await git(origin, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base");
  const sha = await git(origin, "rev-parse", "HEAD");
  const opened: string[] = [];
  const server = sessionServer(
    async (dir) => {
      opened.push(dir);
      return { site: "http://127.0.0.1:1", canvas: "/__lienzo/", close: async () => {} };
    },
    path.join(scratch, "work-folder"),
    0,
  );
  const call = (route: string, body?: unknown) =>
    fetch(new URL(route, server.url), body ? { method: "POST", body: JSON.stringify(body) } : {});
  const config = { frames: [{ id: "home", path: "/" }] };
  const changed = async (): Promise<string[]> =>
    ((await (await call("/changed")).json()) as { changed: { path: string }[] }).changed.map(
      (file) => file.path,
    );

  try {
    await call("/start", { repo: origin, sha, root: "web", config });

    expect(opened[0]!.endsWith("/web")).toBe(true);
    expect(JSON.parse(await Bun.file(path.join(opened[0]!, "lienzo.json")).text())).toEqual(config);
    expect(await changed()).toEqual([]);

    await Bun.write(path.join(opened[0]!, "lienzo.json"), '{"frames":[]}');
    expect(await changed()).toEqual(["web/lienzo.json"]);
  } finally {
    await server.stop(true);
  }
});
