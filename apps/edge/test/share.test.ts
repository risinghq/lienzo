import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { decode, encode, type Frame } from "@risinghq/lienzo/share/frame";
import { share, type Shared } from "../../../packages/lienzo/src/share/client.ts";
import { grantUrl } from "../src/hosts/claims.ts";
import { issueToken, signUp } from "../src/records/db.ts";
import { migrate } from "./d1.ts";

const SECRET = "a session secret";
const UI = "lienzo.edge.test";

const bundle = await Bun.build({
  entrypoints: [join(import.meta.dir, "../src/index.ts")],
  target: "node",
  conditions: ["workerd", "worker", "browser"],
  external: ["cloudflare:*"],
});
const edge = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: await bundle.outputs[0]!.text(),
    compatibilityDate: "2026-11-01",
    bindings: { SESSION_SECRET: SECRET },
    d1Databases: ["DB"],
    durableObjects: { SHARES: { className: "ShareRoom", useSQLite: true } },
  }),
);
const address = (await edge.ready).host;
const db = (await edge.getD1Database("DB")) as unknown as D1Database;
let token = "";

// A dev server with an endless event stream and a websocket that echoes.
let left = 0;
const site = Bun.serve({
  port: 0,
  idleTimeout: 0,
  fetch(request, server) {
    const { pathname } = new URL(request.url);
    if (pathname === "/socket") {
      return server.upgrade(request) ? undefined : new Response("no upgrade", { status: 400 });
    }
    if (pathname === "/echo") return new Response(request.body);
    if (pathname !== "/events") return new Response("page");

    const body = new ReadableStream({
      start: (stream) => stream.enqueue("data: first\n\n"),
      cancel: () => void left++,
    });

    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  },
  websocket: {
    message: (socket, message) => void socket.send(message),
  },
});

beforeAll(async () => {
  await migrate(db);
  await signUp(db, { login: "ana", id: 1, isMember: false }, Date.now());
  token = await issueToken(db, "ana", "laptop", Date.now());
});
afterAll(async () => {
  await site.stop(true);
  await edge.dispose();
});

// The edge names its hosts under a domain; every one of them is this address.
const call = (url: URL, init: RequestInit = {}) =>
  fetch(`http://${address}${url.pathname}${url.search}`, {
    redirect: "manual",
    ...init,
    headers: { ...(init.headers as Record<string, string>), host: url.host },
  });

const register = async (url: string | URL | Request, init?: RequestInit) => {
  const response = await call(new URL(String(url)), init);
  const answer = (await response.json()) as { link: string; connect: string };
  const { pathname } = new URL(answer.connect);

  return Response.json({ ...answer, connect: `ws://${address}${pathname}` });
};

const until = async (holds: () => boolean | Promise<boolean>) => {
  const end = Date.now() + 5_000;
  while (!(await holds())) {
    if (Date.now() > end) throw new Error("the condition never held");
    await Bun.sleep(10);
  }
};

async function visit(link: string) {
  const entered = await call(new URL(link));
  const cookie = entered.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error(`the link answered ${entered.status}: ${await entered.text()}`);
  const { origin } = new URL(link);
  const get = (path: string, init: RequestInit = {}) =>
    call(new URL(path, origin), { ...init, headers: { cookie, ...(init.headers as object) } });
  const socket = (path: string) => {
    const opened = new WebSocket(`ws://${address}${path}`, {
      headers: { cookie, host: new URL(origin).host },
    } as unknown as string[]);
    opened.binaryType = "arraybuffer";

    return opened;
  };

  return { get, socket };
}

async function shared(): Promise<Shared> {
  const opened = await share({
    site: site.url.origin,
    edge: `https://${UI}`,
    token,
    name: "site",
    fetch: register as typeof fetch,
  });
  const page = await visit(opened.link);
  await until(async () => (await page.get("/")).status === 200);

  return opened;
}

const event = (target: WebSocket, name: "open" | "close") =>
  new Promise<void>((resolve) => target.addEventListener(name, () => resolve(), { once: true }));

const message = (target: WebSocket) =>
  new Promise<string | ArrayBuffer>((resolve) => {
    target.addEventListener("message", ({ data }) => resolve(data as string | ArrayBuffer), {
      once: true,
    });
  });

test("an event stream reaches the page while it is open, and leaving it ends it at the dev server", async () => {
  const opened = await shared();
  const page = await visit(opened.link);

  const events = await page.get("/events");
  const reader = events.body!.getReader();
  const { value } = await reader.read();
  expect(new TextDecoder().decode(value)).toBe("data: first\n\n");

  const before = left;
  await reader.cancel();
  await until(() => left === before + 1);
  opened.close();
});

test("a page's websocket carries text and bytes both ways, and closes when the developer leaves", async () => {
  const opened = await shared();
  const socket = (await visit(opened.link)).socket("/socket");
  await event(socket, "open");

  socket.send("hello");
  expect(await message(socket)).toBe("hello");
  socket.send(new Uint8Array([1, 2, 3]));
  expect([...new Uint8Array((await message(socket)) as ArrayBuffer)]).toEqual([1, 2, 3]);

  const closed = event(socket, "close");
  opened.close();
  await closed;
});

// The canvas takes a file of up to 10 MB with a note, from a guest too.
test("a file of 10 MB goes to the dev server and back whole", async () => {
  const opened = await shared();
  const page = await visit(opened.link);
  const file = new Uint8Array(10 * 1024 * 1024).map((_, at) => at % 251);

  const reply = await page.get("/echo", { method: "POST", body: file });
  expect(reply.status).toBe(200);
  expect(Bun.hash(await reply.arrayBuffer())).toBe(Bun.hash(file));
  opened.close();
});

// Connects as a developer whose client answers nothing by itself.
async function silentDeveloper(headers: Record<string, string>) {
  const registered = await register(`https://${UI}/shares`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: "site" }),
  });
  const { link, connect } = (await registered.json()) as { link: string; connect: string };
  const socket = new WebSocket(connect, {
    headers: { authorization: `Bearer ${token}`, ...headers },
  } as unknown as string[]);
  socket.binaryType = "arraybuffer";
  await event(socket, "open");

  return { link, socket };
}

test("a viewer's mirror socket cannot answer another person's request", async () => {
  const { link, socket: developer } = await silentDeveloper({});
  const label = new URL(link).hostname.split(".")[0]!;
  const domain = UI.split(".").slice(1).join(".");
  const viewer = await visit(await grantUrl(SECRET, { label, epoch: 0 }, "viewer", domain, "/"));
  const watching = message(developer);
  const mirror = viewer.socket("/__lz/mirror?frame=home");
  await event(mirror, "open");
  await watching;

  const asked = message(developer);
  const answered = (await visit(link)).get("/");
  const { id } = decode((await asked) as ArrayBuffer).head as { id: number };
  const answer = (text: string): Frame => ({
    head: { id, status: 200, headers: [] },
    body: new Uint8Array(new TextEncoder().encode(text)),
  });
  mirror.send(encode(answer("forged")));
  await Bun.sleep(100);
  developer.send(encode(answer("real")));

  expect(await (await answered).text()).toBe("real");
  mirror.close();
  developer.close();
});

test("revoking a share ends its cookies and agent tokens, and a new link opens it again", async () => {
  const opened = await shared();
  const { hostname, origin } = new URL(opened.link);
  const [label] = hostname.split(".");
  const owner = { authorization: `Bearer ${token}` };
  const { id } = (await db
    .prepare("SELECT id FROM sessions WHERE label = ?")
    .bind(label)
    .first<{ id: string }>())!;
  const visitor = await visit(opened.link);
  const minted = await call(new URL("/__lz/agent", origin), { headers: owner });
  const agent = { authorization: `Bearer ${((await minted.json()) as { token: string }).token}` };
  const asAgent = () => call(new URL("/__lienzo/mcp", origin), { headers: agent });
  expect((await visitor.get("/")).status).toBe(200);
  expect((await asAgent()).status).toBe(200);
  const mirror = visitor.socket("/__lz/mirror?frame=800x600:/");
  await event(mirror, "open");
  const reader = (await visitor.get("/events")).body!.getReader();
  await reader.read();
  const before = left;
  const revoked = await call(new URL(`https://${UI}/hosts/${id}/revoke`), {
    method: "POST",
    headers: owner,
  });

  expect(revoked.status).toBe(200);
  await until(() => mirror.readyState !== WebSocket.OPEN);
  expect((await reader.read()).done).toBe(true);
  await until(() => left === before + 1);
  expect((await visitor.get("/")).status).toBe(403);
  expect((await visitor.get("/", { headers: { "x-lz-epoch": "9" } })).status).toBe(403);
  expect((await visitor.get("/__lienzo/api/role")).status).toBe(403);
  expect((await asAgent()).status).toBe(403);

  const fresh = await call(new URL(`https://${UI}/hosts/${id}/link`), {
    method: "POST",
    headers: owner,
  });
  const again = await visit(((await fresh.json()) as { link: string }).link);
  expect((await again.get("/")).status).toBe(200);
  opened.close();
});

test("a developer's client that carries no sockets leaves the page's upgrade refused", async () => {
  const { link, socket: developer } = await silentDeveloper({});
  const page = await visit(link);

  const refused = await page.get("/socket", {
    headers: { connection: "upgrade", upgrade: "websocket" },
  });

  expect(refused.status).toBe(501);
  developer.close();
});
