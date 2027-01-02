import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { grantUrl } from "../src/hosts/claims.ts";
import { issueToken, recordSession, signUp } from "../src/records/db.ts";
import { migrate } from "./d1.ts";

// Revoking the links of a hosted session, through the Worker and the object
// behind the session. Only the container is a stand-in: its library would start
// a Docker image, so here it passes each request to `site`, and each body through
// a stream of its own, as the library does.

const SECRET = "a session secret";
const UI = "lienzo.edge.test";
const DOMAIN = "edge.test";

const left = { events: 0, sockets: 0 };
let announce = () => {};
const site = Bun.serve({
  port: 0,
  idleTimeout: 0,
  fetch(request, server) {
    const { pathname } = new URL(request.url);
    if (pathname === "/socket") {
      return server.upgrade(request) ? undefined : new Response("no upgrade", { status: 400 });
    }
    if (pathname !== "/events") return new Response("page");

    const body = new ReadableStream({
      start(stream) {
        stream.enqueue("data: first\n\n");
        announce = () => stream.enqueue("data: next\n\n");
      },
      cancel: () => void left.events++,
    });

    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  },
  websocket: {
    message: (socket, message) => void socket.send(message),
    close: () => void left.sockets++,
  },
});

const STAND_IN = `
import { DurableObject } from "cloudflare:workers";
export class ContainerProxy {}
export class Container extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = { storage: ctx.storage, container: { running: true } };
  }
  async startAndWaitForPorts() {}
  async containerFetch(request) {
    const { pathname } = new URL(request.url);
    const answer = await fetch(new Request("${site.url.origin}" + pathname, request));
    if (answer.body === null) return answer;
    const { readable, writable } = new IdentityTransformStream();
    answer.body.pipeTo(writable).catch(() => {});
    return new Response(readable, answer);
  }
}`;

const bundle = await Bun.build({
  entrypoints: [join(import.meta.dir, "../src/index.ts")],
  target: "node",
  conditions: ["workerd", "worker", "browser"],
  external: ["cloudflare:*"],
  plugins: [
    {
      name: "container stand-in",
      setup(build) {
        build.onResolve({ filter: /^@cloudflare\/containers$/ }, () => ({
          path: "containers",
          namespace: "stand-in",
        }));
        build.onLoad({ filter: /.*/, namespace: "stand-in" }, () => ({
          contents: STAND_IN,
          loader: "js",
        }));
      },
    },
  ],
});
const edge = new Miniflare(
  convertV4MiniflareOptions({
    modules: true,
    script: await bundle.outputs[0]!.text(),
    compatibilityDate: "2026-11-01",
    bindings: { SESSION_SECRET: SECRET },
    d1Databases: ["DB"],
    durableObjects: { SESSIONS: { className: "SessionRunner", useSQLite: true } },
  }),
);
const address = (await edge.ready).host;
const db = (await edge.getD1Database("DB")) as unknown as D1Database;
let token = "";
let label = "";

beforeAll(async () => {
  await migrate(db);
  await signUp(db, { login: "ana", id: 1, isMember: false }, Date.now());
  token = await issueToken(db, "ana", "laptop", Date.now());
  label = await recordSession(db, "site", "abc", "ana", Date.now());
});
afterAll(async () => {
  await site.stop(true);
  await edge.dispose();
});

const call = (host: string, path: string, init: RequestInit = {}) =>
  fetch(`http://${address}${path}`, {
    redirect: "manual",
    ...init,
    headers: { ...(init.headers as Record<string, string>), host },
  });

// Follows a new editor link of the session's current epoch.
async function editor(epoch: number) {
  const link = new URL(await grantUrl(SECRET, { label, epoch }, "editor", DOMAIN, "/"));
  const entered = await call(link.host, `${link.pathname}${link.search}`);
  const cookie = entered.headers.get("set-cookie")!.split(";")[0]!;

  return {
    get: (path: string) => call(link.host, path, { headers: { cookie } }),
    socket: () =>
      new WebSocket(`ws://${address}/socket`, {
        headers: { cookie, host: link.host },
      } as unknown as string[]),
  };
}

const event = <Name extends "open" | "close" | "message">(target: WebSocket, name: Name) =>
  new Promise<WebSocketEventMap[Name]>((resolve) =>
    target.addEventListener(name, resolve, { once: true }),
  );

const until = async (holds: () => boolean) => {
  const end = Date.now() + 5_000;
  while (!holds()) {
    if (Date.now() > end) throw new Error("the condition never held");
    await Bun.sleep(10);
  }
};

test("revoking a session's links ends its open sockets and event streams, and a new link opens them again", async () => {
  const guest = await editor(0);
  const socket = guest.socket();
  await event(socket, "open");
  socket.binaryType = "arraybuffer";
  socket.send("hello");
  expect((await event(socket, "message")).data).toBe("hello");
  socket.send(new Uint8Array([1, 2, 3]));
  const { data } = await event(socket, "message");
  expect([...new Uint8Array(data as ArrayBuffer)]).toEqual([1, 2, 3]);

  const reader = (await guest.get("/events")).body!.getReader();
  expect(new TextDecoder().decode((await reader.read()).value)).toBe("data: first\n\n");
  announce();
  expect(new TextDecoder().decode((await reader.read()).value)).toBe("data: next\n\n");

  const closed = event(socket, "close");
  const revoked = await call(UI, "/hosts/abc/revoke", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });
  expect(revoked.status).toBe(200);

  expect((await closed).code).toBe(1008);
  expect((await reader.read()).done).toBe(true);
  await until(() => left.sockets === 1);
  // The library's pipe learns that nobody reads when it next has an event.
  announce();
  await until(() => left.events === 1);
  expect((await guest.get("/")).status).toBe(403);

  const again = (await editor(1)).socket();
  await event(again, "open");
  again.send("back");
  expect((await event(again, "message")).data).toBe("back");
  again.close();
  await until(() => left.sockets === 2);
}, 20_000);
