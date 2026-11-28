import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { cloud } from "../src/app.ts";
import type { GitHub, User } from "../src/github.ts";
import type { Tunnel } from "../src/proxy.ts";
import { Sessions, type Driver, type Spec } from "../src/sessions.ts";
import { Vault } from "../src/vault.ts";

// The sandbox: echoes what reached it, streams events, and echoes on a socket
// with Vite's subprotocol.
const sandbox = Bun.serve<{ protocol: string }>({
  port: 0,
  hostname: "127.0.0.1",
  fetch(request, server) {
    const url = new URL(request.url);
    if (url.pathname === "/hmr") {
      const protocol = request.headers.get("sec-websocket-protocol") ?? "";
      const upgraded = server.upgrade(request, {
        data: { protocol },
        headers: { "sec-websocket-protocol": protocol },
      });
      return upgraded ? undefined : new Response("no upgrade", { status: 400 });
    }
    if (url.pathname === "/events") {
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode("data: one\n\n"));
          await Bun.sleep(50);
          controller.enqueue(new TextEncoder().encode("data: two\n\n"));
          controller.close();
        },
      });
      return new Response(stream, { headers: { "content-type": "text/event-stream" } });
    }
    return Response.json({
      path: url.pathname + url.search,
      host: request.headers.get("host"),
      cookie: request.headers.get("cookie"),
    });
  },
  websocket: {
    message(socket, message) {
      socket.send(`${socket.data.protocol}:${message}`);
    },
  },
});

const ada: User = { id: 1, login: "ada", name: "Ada" };
const bob: User = { id: 2, login: "bob", name: "Bob" };
const byCode: Record<string, User> = { ada, bob };

const started: Spec[] = [];
const stopped: string[] = [];
const driver: Driver = {
  provides: ["GH_TOKEN"],
  async start(spec) {
    started.push(spec);
    if (spec.folder === "breaks") throw new Error("bun install exited with code 1");
    return {
      target: new URL(`http://127.0.0.1:${sandbox.port}/`),
      stop: async () => void stopped.push(spec.repo),
    };
  },
  async clear() {},
};

let challenge = "";
const fakeGitHub: GitHub = {
  authorizeUrl(state, sent) {
    challenge = sent;
    return `https://github.test/authorize?state=${state}`;
  },
  async exchange(code, verifier) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    if (Buffer.from(digest).toString("base64url") !== challenge) throw new Error("bad verifier");
    return { value: `token-${code}`, expires: Date.now() + 60_000 };
  },
  async user(token) {
    return byCode[token.replace("token-", "")]!;
  },
  async repos() {
    return [{ name: "acme/site", defaultBranch: "main" }];
  },
  async hasBranch(_token, _repo, branch) {
    return branch === "main" || branch === "design";
  },
  async file(_token, repo, _branch, path) {
    return files[`${repo}/${path}`];
  },
};

// The lienzo.json of each project folder that has one.
const files: Record<string, string> = {
  "acme/site/broken/lienzo.json": '{ "dev": "dev", }',
  "acme/site/shop/lienzo.json": JSON.stringify({
    env: {
      SHOP_KEY: { description: "La clave de la tienda", docs: "https://shop.test/keys" },
      GH_TOKEN: { description: "El token de GitHub" },
    },
  }),
};

const origin = "http://cloud.test";
let sessions: Sessions;
let server: ReturnType<typeof Bun.serve<Tunnel>>;
let base = "";
const KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
let values = "";
let vault: Vault;

beforeEach(async () => {
  await server?.stop(true);
  sessions = new Sessions(driver, 2);
  const home = await mkdtemp(path.join(os.tmpdir(), "lienzo-cloud-"));
  values = path.join(home, "values.json");
  vault = await Vault.open(values, KEY);
  const app = cloud(origin, fakeGitHub, sessions, vault);
  server = Bun.serve<Tunnel>({ port: 0, fetch: app.fetch, websocket: app.websocket });
  base = `http://127.0.0.1:${server.port}`;
  started.length = 0;
  stopped.length = 0;
});

afterAll(async () => {
  await server.stop(true);
  await sandbox.stop(true);
});

type Jar = Map<string, string>;

async function send(jar: Jar, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
  if (init.method === "POST" && !headers.has("origin")) headers.set("origin", origin);
  const answer = await fetch(`${base}${path}`, { ...init, headers, redirect: "manual" });
  for (const set of answer.headers.getSetCookie()) {
    const [pair] = set.split(";");
    const [name, value] = pair!.split("=");
    if (value) jar.set(name!, value);
    else jar.delete(name!);
  }

  return answer;
}

async function signIn(code: string): Promise<Jar> {
  const jar: Jar = new Map();
  const login = await send(jar, "/_cloud/login");
  const state = new URL(login.headers.get("location")!).searchParams.get("state");
  await send(jar, `/_cloud/callback?state=${state}&code=${code}`);

  return jar;
}

function form(fields: Record<string, string>): RequestInit {
  return { method: "POST", body: new URLSearchParams(fields) };
}

// Starts a session as ada, who signed in on the jar, and opens it once it is
// ready.
async function opened(jar: Jar, fields: Record<string, string> = { repo: "acme/site" }) {
  await send(jar, "/_cloud/sessions", form(fields));
  const [session] = sessions.of(ada.id);
  while (session!.state === "starting") await Bun.sleep(5);
  await send(jar, `/_cloud/open/${session!.id}`);

  return session!;
}

test("a callback whose state the cloud did not issue signs no one in", async () => {
  const jar: Jar = new Map();
  const answer = await send(jar, "/_cloud/callback?state=forged&code=ada");

  expect(answer.status).toBe(400);
  expect(jar.has("lienzo_user")).toBe(false);
});

test("a signed-in user starts a session on the default branch and opens the project", async () => {
  const adaJar = await signIn("ada");
  await opened(adaJar, { repo: "acme/site", folder: "/sites/linear/" });

  expect(
    started.map(({ repo, branch, folder, token }) => ({ repo, branch, folder, token })),
  ).toEqual([{ repo: "acme/site", branch: "main", folder: "sites/linear", token: "token-ada" }]);
  const answer = await send(adaJar, "/page?x=1");
  expect(await answer.json()).toEqual({
    path: "/page?x=1",
    host: `127.0.0.1:${sandbox.port}`,
    cookie: null,
  });
});

test("the project sees its own cookies and none of the cloud's", async () => {
  const adaJar = await signIn("ada");
  await opened(adaJar);
  adaJar.set("theme", "dark");

  const answer = await send(adaJar, "/");
  expect(((await answer.json()) as { cookie: string }).cookie).toBe("theme=dark");
});

test.each<{ name: string; fields: Record<string, string> }>([
  { name: "a repository the user cannot push to", fields: { repo: "acme/other" } },
  { name: "a branch the repository lacks", fields: { repo: "acme/site", branch: "nope" } },
  { name: "a folder that climbs out", fields: { repo: "acme/site", folder: "sites/../.." } },
  { name: "a lienzo.json that does not parse", fields: { repo: "acme/site", folder: "broken" } },
])("a session on $name is refused before a sandbox starts", async ({ fields }) => {
  const jar = await signIn("ada");
  const answer = await send(jar, "/_cloud/sessions", form(fields));

  expect(answer.status).toBe(400);
  expect(started).toEqual([]);
});

test("a project's env values are asked once, kept, and reach only its sandbox", async () => {
  const jar = await signIn("ada");
  const shop = { repo: "acme/site", branch: "main", folder: "shop" };

  const asked = await send(jar, "/_cloud/sessions", form({ repo: "acme/site", folder: "shop" }));
  const page = await asked.text();
  expect(asked.status).toBe(200);
  expect(page).toContain('name="env.SHOP_KEY"');
  expect(page).toContain("https://shop.test/keys");
  expect(page).not.toContain("env.GH_TOKEN");

  const empty = await send(jar, "/_cloud/sessions", form({ ...shop, asked: "1" }));
  expect(empty.status).toBe(400);
  expect(await empty.text()).toContain("faltan valores: SHOP_KEY");
  expect(started).toEqual([]);

  await send(jar, "/_cloud/sessions", form({ ...shop, asked: "1", "env.SHOP_KEY": "sk-1" }));
  await send(jar, "/_cloud/sessions", form({ repo: "acme/site", folder: "shop" }));
  expect(started.map((spec) => spec.env)).toEqual([{ SHOP_KEY: "sk-1" }, { SHOP_KEY: "sk-1" }]);
  await sessions.stopAll();

  const change = await send(jar, "/_cloud/sessions", form({ ...shop, change: "on" }));
  const kept = await change.text();
  expect(kept).toContain("guardado");
  expect(kept).not.toContain("sk-1");
  await send(jar, "/_cloud/sessions", form({ ...shop, asked: "1", "env.SHOP_KEY": "sk-2" }));
  expect(started.at(-1)!.env).toEqual({ SHOP_KEY: "sk-2" });
});

test("a form posted from another site starts nothing", async () => {
  const jar = await signIn("ada");
  const answer = await send(jar, "/_cloud/sessions", {
    ...form({ repo: "acme/site" }),
    headers: { origin: "http://evil.test" },
  });

  expect(answer.status).toBe(403);
  expect(started).toEqual([]);
});

test("another user can neither open nor stop a session", async () => {
  const adaJar = await signIn("ada");
  const session = await opened(adaJar);
  const bobJar = await signIn("bob");
  bobJar.set("lienzo_open", session.id);

  expect((await send(bobJar, "/")).headers.get("location")).toBe("/_cloud/");
  await send(bobJar, `/_cloud/sessions/${session.id}/stop`, { method: "POST" });
  expect(stopped).toEqual([]);

  await send(adaJar, `/_cloud/sessions/${session.id}/stop`, { method: "POST" });
  expect(stopped).toEqual(["acme/site"]);
  expect((await send(adaJar, "/")).headers.get("location")).toBe("/_cloud/");
});

test("a sandbox that fails shows why on the sessions page", async () => {
  const jar = await signIn("ada");
  await send(jar, "/_cloud/sessions", form({ repo: "acme/site", folder: "breaks" }));
  const [session] = sessions.of(ada.id);
  while (session!.state === "starting") await Bun.sleep(5);

  expect(await (await send(jar, "/_cloud/")).text()).toContain("bun install exited with code 1");
});

test("the server refuses a session past its limit", async () => {
  const jar = await signIn("ada");
  await send(jar, "/_cloud/sessions", form({ repo: "acme/site" }));
  await send(jar, "/_cloud/sessions", form({ repo: "acme/site" }));
  const third = await send(jar, "/_cloud/sessions", form({ repo: "acme/site" }));

  expect(third.status).toBe(400);
  expect(started).toHaveLength(2);
});

test("an event stream reaches the browser as the sandbox sends it", async () => {
  const adaJar = await signIn("ada");
  await opened(adaJar);

  const answer = await send(adaJar, "/events");
  expect(await answer.text()).toBe("data: one\n\ndata: two\n\n");
});

test("a socket passes both ways with its subprotocol", async () => {
  const adaJar = await signIn("ada");
  await opened(adaJar);
  const cookie = [...adaJar].map(([name, value]) => `${name}=${value}`).join("; ");
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/hmr`, {
    protocols: ["vite-hmr"],
    headers: { cookie },
  } as unknown as string[]);

  const reply = await new Promise<string>((resolve, reject) => {
    socket.onopen = () => socket.send("ping");
    socket.onmessage = (event) => resolve(String(event.data));
    socket.onerror = () => reject(new Error("the socket failed"));
  });
  socket.close();

  expect(socket.protocol).toBe("vite-hmr");
  expect(reply).toBe("vite-hmr:ping");
});
