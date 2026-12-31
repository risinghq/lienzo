import { mkdtemp, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "bun:test";
import { repoOf } from "../src/cloud/checkout.ts";
import { loadCredentials, saveCredentials } from "../src/cloud/credentials.ts";
import { choose, describe, link, type Checkout } from "../src/cloud/link.ts";
import { login } from "../src/cloud/login.ts";

type Reply = Record<string, unknown> | number;

// GitHub's device flow and the edge, answering each call from a script.
function fake(polls: Reply[]) {
  const calls: { url: string; body: string }[] = [];
  const answer = (reply: Reply) =>
    typeof reply === "number" ? new Response("no", { status: reply }) : Response.json(reply);
  const handler = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body ?? "") });
    if (url === "https://edge.test/cli") return Response.json({ clientId: "cid" });
    if (url.endsWith("/login/device/code")) {
      return Response.json({
        device_code: "dc",
        user_code: "ABCD-1234",
        verification_uri: "https://github.com/login/device",
        interval: 1,
        expires_in: 900,
      });
    }
    if (url.endsWith("/login/oauth/access_token")) return answer(polls.shift() ?? 500);
    if (url === "https://edge.test/cli/token") {
      return Response.json({ token: `lz_${"a".repeat(64)}`, login: "ana" });
    }
    if (url === "https://edge.test/projects") {
      return Response.json({ ok: true, id: "p1", url: "https://edge.test/project/p1" });
    }
    return new Response("?", { status: 404 });
  }) as unknown as typeof fetch;

  return { calls, handler };
}

test("login waits out pending and slow_down, then trades the GitHub token for a Lienzo one", async () => {
  const { calls, handler } = fake([
    { error: "authorization_pending" },
    { error: "slow_down" },
    { access_token: "gho_x" },
  ]);
  const slept: number[] = [];
  const told: string[] = [];

  const credentials = await login(
    "https://edge.test",
    {
      fetch: handler,
      sleep: async (ms) => void slept.push(ms),
      tell: (message) => void told.push(message),
    },
    "laptop",
  );

  expect(credentials).toEqual({
    edge: "https://edge.test",
    token: `lz_${"a".repeat(64)}`,
    login: "ana",
  });
  expect(told[0]).toContain("ABCD-1234");
  expect(slept).toEqual([1000, 1000, 6000]);
  expect(JSON.parse(calls.at(-1)!.body)).toEqual({ accessToken: "gho_x", label: "laptop" });
});

test("login stops when the person denies it", async () => {
  const { handler } = fake([{ error: "access_denied" }]);

  await expect(
    login("https://edge.test", { fetch: handler, sleep: async () => {}, tell: () => {} }, "x"),
  ).rejects.toThrow("denied");
});

test("credentials are kept for the owner alone", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "lienzo-home-"));
  const credentials = { edge: "https://edge.test", token: "lz_t", login: "ana" };

  expect(await loadCredentials(home)).toBeUndefined();
  await saveCredentials(credentials, home);

  expect(await loadCredentials(home)).toEqual(credentials);
  const file = path.join(home, ".config/lienzo/token");
  expect((await stat(file)).mode & 0o777).toBe(0o600);
  expect(JSON.parse(await readFile(file, "utf8"))).toEqual(credentials);
});

test.each([
  ["https://github.com/acme/site.git", "acme/site"],
  ["git@github.com:acme/site.git", "acme/site"],
  ["https://github.com/acme/site", "acme/site"],
  ["git@gitlab.com:acme/site.git", undefined],
])("the remote %s is the repo %s", (remote, repo) => {
  expect(repoOf(remote)).toBe(repo);
});

const files: Record<string, string> = {
  "package.json": "{}",
  "web/package.json": JSON.stringify({ dependencies: { next: "1" } }),
  "web/app/page.tsx": "",
  "web/app/about/page.tsx": "",
};
const checkout = (root: string, settings?: Checkout["settings"]): Checkout => ({
  repo: "acme/site",
  root,
  paths: Object.keys(files),
  read: async (file) => files[file],
  settings,
});

test("link offers the folder the person stands in, else the first one with a stack, and registers it", async () => {
  const fromTop = await choose(checkout(""));
  expect(fromTop.root).toBe("web");
  expect(describe("acme/site", fromTop)).toBe(
    'acme/site/web: next, build "build" to out, frames / /about',
  );

  const { calls, handler } = fake([]);
  const url = await link(
    { edge: "https://edge.test", token: "lz_t", login: "ana" },
    checkout(""),
    fromTop,
    handler,
  );

  expect(url).toBe("https://edge.test/project/p1");
  const sent = JSON.parse(calls[0]!.body);
  expect(sent.repo).toBe("acme/site");
  expect(sent.root).toBe("web");
  expect(sent.config.output).toBe("out");
});

const gone = () => Promise.reject(new Error("ENOTFOUND"));
const page = { status: 404, headers: { "content-type": "text/html" } };

test.each([
  ["does not answer", gone],
  ["does not know your sign-in", async () => new Response("unauthorized", { status: 401 })],
  ["no lienzo runs at https://old.test", async () => new Response("<h1>Parked</h1>", page)],
])("a saved sign-in the edge does not take says to sign in again: %s", async (reason, answer) => {
  const credentials = { edge: "https://old.test", token: "lz_t", login: "ana" };
  const here = checkout("web");
  const linked = link(credentials, here, await choose(here), answer as unknown as typeof fetch);

  await expect(linked).rejects.toThrow(reason);
  await expect(linked).rejects.toThrow("run `lienzo login`");
});

test("link sends the settings kept on this machine, none that the folder commits, and refuses what lienzo rejects", async () => {
  const { calls, handler } = fake([]);
  const credentials = { edge: "https://edge.test", token: "lz_t", login: "ana" };
  const linked = async (settings: Checkout["settings"]) => {
    const here = checkout("web", settings);
    await link(credentials, here, await choose(here), handler);

    return JSON.parse(calls.at(-1)!.body).config;
  };

  expect(await linked({ text: '{"dev":"start"}', committed: true })).toBeUndefined();
  expect((await linked({ text: '{"dev":"start"}', committed: false })).dev).toBe("start");
  await expect(linked({ text: '{"frames":"no"}', committed: true })).rejects.toThrow();
});
