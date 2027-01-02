import { afterAll, beforeAll, expect, test } from "bun:test";
import { parseConfig } from "@risinghq/lienzo/config";
import { getPlatformProxy } from "wrangler";
import { grantUrl } from "../src/hosts/claims.ts";
import { addProject, issueToken, recordSession, signUp } from "../src/records/db.ts";
import { ended } from "../src/sessions/ended.ts";
import type { Env } from "../src/routes/env.ts";
import { seal } from "../src/lib/cookies.ts";
import worker, { handle } from "../src/worker.ts";
import { migrate } from "./d1.ts";

const platform = await getPlatformProxy<Pick<Env, "CAPTURES" | "DB">>({ persist: false });
afterAll(() => platform.dispose());
beforeAll(() => migrate(platform.env.DB));

const env: Env = {
  CAPTURES: platform.env.CAPTURES,
  DB: platform.env.DB,
  JOBS: undefined as unknown as DurableObjectNamespace,
  SESSIONS: undefined as unknown as Env["SESSIONS"],
  SHARES: undefined as unknown as Env["SHARES"],
  SITE: { fetch: async () => new Response("<h1>lienzo</h1>") } as unknown as Fetcher,
  TOKEN: "secret",
};
const send = (path: string, init: RequestInit = {}, token = "secret") =>
  handle(
    new Request(`https://edge.test${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}` },
    }),
    env,
  );

const sha = "a".repeat(40);

test("only a read of a page or a file of the site reaches it, and it needs no token", async () => {
  const reached: string[] = [];
  const site = {
    fetch: async (request: Request) => {
      reached.push(`${request.method} ${new URL(request.url).pathname}`);
      return new Response("site");
    },
  } as unknown as Fetcher;
  const call = (method: string, path: string) =>
    handle(new Request(`https://edge.test${path}`, { method }), { ...env, SITE: site });

  const pages = ["/", "/canvas", "/agents", "/start", "/playground/page", "/assets/index.css"];
  for (const page of pages) expect((await call("GET", page)).status).toBe(200);
  const head = await call("HEAD", "/canvas");
  expect([head.status, await head.text()]).toEqual([200, ""]);
  expect(reached).toEqual([...pages.map((page) => `GET ${page}`), "HEAD /canvas"]);
  reached.length = 0;

  // An address that exists asks who is calling. One that does not says so.
  const refused = [
    await call("GET", "/projects"),
    await call("GET", `/manifests/${sha}`),
    await call("POST", "/"),
    await call("GET", "/canvas/other"),
  ];
  expect(refused.map((response) => response.status)).toEqual([401, 401, 404, 404]);
  expect(reached).toEqual([]);
});

test("an unknown address shows a browser a page and a command a line", async () => {
  const visit = (accept: string) =>
    handle(new Request("https://edge.test/elsewhere", { headers: { accept } }), env);

  const page = await visit("text/html,application/xhtml+xml");
  expect(page.status).toBe(404);
  expect(page.headers.get("content-type")).toStartWith("text/html");
  expect(await page.text()).toContain('href="/app"');

  expect(await (await visit("*/*")).text()).toBe("not found");
});

test("another origin sends nothing here, and a form sent signed out returns to its page", async () => {
  const post = (headers: Record<string, string>) =>
    handle(new Request("https://edge.test/project/p1/open", { method: "POST", headers }), env);

  expect((await post({ origin: "https://site-bcdf.edge.test" })).status).toBe(403);

  const next = async (referer: string) => {
    const signIn = await post({ origin: "https://edge.test", referer });
    expect(signIn.status).toBe(303);

    return new URL(signIn.headers.get("location")!).searchParams.get("next");
  };
  expect(await next("https://edge.test/project/p1")).toBe("/project/p1");
  expect(await next("https://evil.test/project/p1")).toBe("/app");
});

test("a runner stores a capture and a reader gets it back, and nobody without the token gets anything", async () => {
  const png = new Uint8Array([137, 80, 78, 71, 9]);
  const put = await send("/blobs", { method: "PUT", body: png });
  const hash = await put.text();

  const manifest = { commit: sha, renderer: "r", frames: { "x@1x1": { png: hash, files: [] } } };
  const stored = await send(`/manifests/${sha}`, { method: "PUT", body: JSON.stringify(manifest) });

  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  expect(stored.status).toBe(204);
  expect(await (await send(`/manifests/${sha}`)).json()).toEqual(manifest);
  const blob = await send(`/blobs/${hash}`);
  expect(blob.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(png);

  expect((await send("/blobs", { method: "PUT", body: png }, "wrong")).status).toBe(401);
  expect((await send(`/manifests/${sha}`, {}, "")).status).toBe(401);
  expect((await send(`/blobs/${hash}`, {}, "wrong")).status).toBe(200);
});

test("the review page shows what the head capture changed against the base, and refuses two renderers", async () => {
  const [before, after] = ["d", "e"].map((c) => c.repeat(40));
  const frame = (png: string) => ({ "home@1x1": { png, files: [] } });
  const put = (m: object) =>
    send(`/manifests/${(m as { commit: string }).commit}`, {
      method: "PUT",
      body: JSON.stringify(m),
    });
  await put({ commit: before, renderer: "r", frames: frame("1".repeat(64)) });
  await put({ commit: after, renderer: "r", frames: frame("2".repeat(64)) });
  const elsewhere = "f".repeat(40);
  await put({ commit: elsewhere, renderer: "other", frames: frame("2".repeat(64)) });

  const page = await send(`/review/${before}/${after}`);
  const html = await page.text();

  expect(page.headers.get("content-type")).toContain("text/html");
  expect(html).toContain("home@1x1");
  expect(html).toContain(`/blobs/${"1".repeat(64)}`);
  expect(html).toContain(`/blobs/${"2".repeat(64)}`);
  expect(html).toContain("<figcaption>difference</figcaption>");
  expect((await send(`/review/${before}/${elsewhere}`)).status).toBe(409);
  expect((await send(`/review/${before}/${"9".repeat(40)}`)).status).toBe(404);
  expect((await send(`/review/${before}/${after}`, {}, "wrong")).status).toBe(302);
  expect((await send(`/manifests/${before}`, {}, "wrong")).status).toBe(401);
});

test("the Worker refuses a manifest filed under another commit, a malformed id and an unknown path", async () => {
  const other = { commit: "b".repeat(40), renderer: "r", frames: {} };

  expect(
    (await send(`/manifests/${sha}`, { method: "PUT", body: JSON.stringify(other) })).status,
  ).toBe(400);
  expect((await send("/blobs/not-a-hash")).status).toBe(400);
  expect((await send(`/manifests/${"c".repeat(40)}`)).status).toBe(404);
  expect((await send("/elsewhere")).status).toBe(404);
});

// A container as the job server answers: one job, its manifest, its PNG.
function fakeJobs(
  png: Uint8Array,
  hash: string,
  commit: string,
  ran: unknown[],
): DurableObjectNamespace {
  const manifest = { commit, renderer: "r", frames: { "x@1x1": { png: hash, files: [] } } };
  const container = {
    async fetch(request: Request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/run") {
        const job = (await request.json()) as { repo: string };
        ran.push(job);
        return job.repo.endsWith("/broken")
          ? Response.json({ ok: false, reason: "no install" }, { status: 422 })
          : Response.json({ ok: true, commit, changed: [{ path: "a.css", content: "b" }] });
      }
      if (pathname === `/manifests/${commit}`) return Response.json(manifest);
      if (pathname === `/blobs/${hash}`) return new Response(png);
      return new Response("no", { status: 404 });
    },
  };

  return {
    idFromName: (name: string) => name,
    get: () => container,
  } as unknown as DurableObjectNamespace;
}

test("a job runs in its container, and its capture lands in the store", async () => {
  const png = new Uint8Array([137, 80, 78, 71, 7]);
  const hash = await (await send("/blobs", { method: "PUT", body: png })).text();
  const commit = "d".repeat(40);
  const ran: unknown[] = [];
  const jobs: Env = { ...env, JOBS: fakeJobs(png, hash, commit, ran) };
  const post = (body: unknown, token = "secret") =>
    handle(
      new Request("https://edge.test/jobs", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { authorization: `Bearer ${token}` },
      }),
      jobs,
    );
  const job = { repo: "https://github.com/acme/site", sha };

  const done = await post(job);

  expect(await done.json()).toEqual({
    ok: true,
    commit,
    changed: [{ path: "a.css", content: "b" }],
  });
  expect(((await (await send(`/manifests/${commit}`)).json()) as { commit: string }).commit).toBe(
    commit,
  );
  expect(await (await post({ ...job, repo: "https://github.com/acme/broken" })).json()).toEqual({
    ok: false,
    reason: "no install",
  });

  await signUp(env.DB, { login: "eva", id: 5, isMember: true }, Date.now());
  const config = parseConfig(`{ "frames": [{ "id": "home", "path": "/" }] }`);
  const stored = { owner: "eva", repo: "acme/shop", root: "apps/web", config };
  const project = await addProject(env.DB, stored, Date.now());
  expect((await post({ project, sha })).status).toBe(200);
  expect(ran.at(-1)).toMatchObject({
    repo: "https://github.com/acme/shop",
    root: "apps/web",
    config,
  });
  expect((await post({ project: "none", sha })).status).toBe(404);

  expect((await post({ ...job, repo: "file:///etc" })).status).toBe(400);
  expect((await post({ ...job, sha: "main" })).status).toBe(400);
  expect((await post(job, "wrong")).status).toBe(401);
});

test("a session's host reaches its dev server as localhost, and its control stays behind the token", async () => {
  const seen: string[] = [];
  const sessions = {
    idFromName: (name: string) => name,
    get: () => ({
      async fetch(request: Request) {
        seen.push(`${request.method} ${request.url}`);

        return Response.json({ ok: true, repo: "https://github.com/acme/site", changed: [] });
      },
      raiseEpoch: async () => {},
    }),
  } as unknown as Env["SESSIONS"];
  const withSessions: Env = { ...env, SESSIONS: sessions, SESSION_SECRET: "edge-secret" };
  const id = "e".repeat(32);
  const label = await recordSession(env.DB, "site", id, "ana", Date.now());
  const post = (path: string, body: unknown, token = "secret") =>
    handle(
      new Request(`https://edge.test${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { authorization: `Bearer ${token}` },
      }),
      withSessions,
    );

  // The host's name opens nothing: a caller needs a grant, or to be the owner.
  const host = `https://${label}.rising.sh`;
  const get = (path: string, headers: Record<string, string> = {}) =>
    handle(new Request(`${host}${path}`, { headers }), withSessions);
  expect(label).toMatch(/^site-[bcdfghjkmnpqrstvwxz2-9]{4}$/);
  expect((await get("/__lienzo/")).status).toBe(403);
  expect(seen).toEqual([]);

  const entered = await handle(
    new Request(
      await grantUrl("edge-secret", { label, epoch: 0 }, "editor", "rising.sh", "/__lienzo/?a=1"),
    ),
    withSessions,
  );
  expect(entered.status).toBe(302);
  expect(entered.headers.get("location")).toBe("/__lienzo/?a=1");
  const set = entered.headers.get("set-cookie")!;
  expect(set).toMatch(
    /^__Host-lz-session=[^;]+; Max-Age=28800; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
  );

  const page = await get("/__lienzo/?a=1", { cookie: set.split(";")[0]! });
  expect(page.status).toBe(200);
  expect(seen).toEqual(["GET http://localhost:8080/__lienzo/?a=1"]);

  // A grant is for one host, and lasts a minute.
  const other = await recordSession(env.DB, "site", "f".repeat(32), "bob", Date.now());
  const wrong = await grantUrl(
    "edge-secret",
    { label: other, epoch: 0 },
    "editor",
    "rising.sh",
    "/",
  );
  expect((await handle(new Request(wrong.replace(other, label)), withSessions)).status).toBe(403);
  const stale = await grantUrl(
    "edge-secret",
    { label, epoch: 0 },
    "editor",
    "rising.sh",
    "/",
    Date.now() - 61_000,
  );
  expect((await handle(new Request(stale), withSessions)).status).toBe(403);
  // A cookie of another host opens nothing here.
  const foreign = `__Host-lz-session=${await seal("edge-secret", `host:${other}:editor:0`, 60)}`;
  expect((await get("/", { cookie: foreign })).status).toBe(403);

  // A viewer's cookie reads and sends nothing. Revoking the host ends it.
  const cookieFor = async (role: string, epoch: number) =>
    `__Host-lz-session=${await seal("edge-secret", `host:${label}:${role}:${epoch}`, 60)}`;
  const viewer = { cookie: await cookieFor("viewer", 0) };
  expect((await get("/", viewer)).status).toBe(200);
  const sent = await handle(
    new Request(`${host}/x`, { method: "POST", headers: viewer }),
    withSessions,
  );
  expect(sent.status).toBe(403);
  // They say where they point, from the canvas itself only.
  const say = (origin: string) =>
    handle(
      new Request(`${host}/__lienzo/api/person`, {
        method: "POST",
        headers: { ...viewer, origin },
        body: "{}",
      }),
      withSessions,
    );
  expect((await say(new URL(host).origin)).status).toBe(200);
  expect((await say("https://elsewhere.example")).status).toBe(403);
  expect((await get("/__lienzo/mcp", viewer)).status).toBe(403);
  const editor = { cookie: await cookieFor("editor", 0) };
  expect((await get("/", editor)).status).toBe(200);

  // Nobody reaches the control server through the host.
  const reached = seen.length;
  expect((await get("/_lienzo_control/changed", viewer)).status).toBe(403);
  expect((await get("/_lienzo_control/changed", editor)).status).toBe(403);
  expect(seen).toHaveLength(reached);

  // A viewer opens the socket of its mirrors, and none of the page's own.
  const upgrade = { upgrade: "websocket" };
  expect((await get("/", { ...viewer, ...upgrade })).status).toBe(403);
  expect((await get("/__lz/mirror", { ...viewer, ...upgrade })).status).toBe(200);
  expect((await get("/", { ...editor, ...upgrade })).status).toBe(200);

  // Another session's page carries this host's cookie. It neither writes nor
  // opens a socket here.
  const write = (origin: string) =>
    handle(
      new Request(`${host}/x`, { method: "POST", headers: { ...editor, origin } }),
      withSessions,
    );
  const elsewhere = `https://${other}.rising.sh`;
  expect((await write(elsewhere)).status).toBe(403);
  expect((await write(host)).status).toBe(200);
  expect((await get("/", { ...editor, ...upgrade, origin: elsewhere })).status).toBe(403);
  expect((await get("/", { ...editor, ...upgrade, origin: host })).status).toBe(200);

  // The owner's CLI token opens the host, as an agent's does; another login's does not.
  const issue = (login: string) => issueToken(env.DB, login, "test", Date.now());
  await signUp(env.DB, { login: "ana", id: 1, isMember: true }, Date.now());
  await signUp(env.DB, { login: "bob", id: 2, isMember: true }, Date.now());
  const [ana, bob] = [await issue("ana"), await issue("bob")];
  expect((await get("/", { authorization: `Bearer ${ana}` })).status).toBe(200);
  expect((await get("/", { authorization: `Bearer ${bob}` })).status).toBe(403);
  seen.length = 0;

  const revokeAs = (token: string) =>
    handle(
      new Request(`https://edge.test/hosts/${id}/revoke`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      }),
      withSessions,
    );
  // The owner makes a link of each role to a session, and nobody else does.
  const linkAs = (token: string, role: string) =>
    handle(
      new Request(`https://lienzo.rising.sh/hosts/${id}/link`, {
        method: "POST",
        body: JSON.stringify({ role }),
        headers: { authorization: `Bearer ${token}` },
      }),
      { ...withSessions, UI_HOST: "lienzo.rising.sh" },
    );
  expect((await linkAs(bob, "viewer")).status).toBe(404);
  expect((await linkAs(ana, "owner")).status).toBe(400);
  for (const role of ["viewer", "editor"]) {
    const { link } = (await (await linkAs(ana, role)).json()) as { link: string };
    const opened = await handle(new Request(link), withSessions);
    expect(opened.headers.get("location")).toBe("/__lienzo/");
    const cookie = opened.headers.get("set-cookie")!.split(";")[0]!;
    expect(await (await get("/__lienzo/api/role", { cookie })).json()).toEqual({
      role,
      session: true,
    });
  }
  const access = (await (await linkAs(ana, "agent")).json()) as { mcp: string; token: string };
  expect(access.mcp).toBe(`${host}/__lienzo/mcp`);
  const asAgent = { authorization: `Bearer ${access.token}` };
  expect((await get("/__lienzo/mcp", asAgent)).status).toBe(200);
  expect((await get("/", asAgent)).status).toBe(403);
  seen.length = 0;

  expect((await revokeAs(bob)).status).toBe(404);
  expect((await get("/", viewer)).status).toBe(200);
  expect((await revokeAs(ana)).status).toBe(200);
  expect((await get("/", viewer)).status).toBe(403);
  expect((await get("/", { cookie: await cookieFor("editor", 1) })).status).toBe(200);
  seen.length = 0;

  expect((await post("/sessions", { repo: "acme/site", sha: "main" })).status).toBe(400);
  expect((await post("/sessions", { repo: "acme/site", sha }, "wrong")).status).toBe(401);
  expect((await post("/sessions", { repo: "acme/site", sha })).status).toBe(501);
  expect((await post("/sessions/nope/proposal", {})).status).toBe(400);

  // A login proposes only from its own session.
  const proposeAs = (token: string) =>
    handle(
      new Request(`https://edge.test/sessions/${id}/proposal`, {
        method: "POST",
        body: JSON.stringify({ base: "main", branch: "x", title: "t" }),
        headers: { authorization: `Bearer ${token}` },
      }),
      withSessions,
    );
  expect((await proposeAs(bob)).status).toBe(403);

  // An unedited session has nothing to propose.
  const empty = await post(`/sessions/${id}/proposal`, { base: "main", branch: "x", title: "t" });
  expect(empty.status).toBe(400);
  expect(seen.at(-1)).toBe("GET http://session/_lienzo_control/changed");
});

// Cloudflare would add its analytics script to these pages: they are the
// project's, so they go out with no-transform, as its server sent them.
test("the HTML of a session and of a share goes out as its server sent it", async () => {
  const html = () =>
    new Response("<h1>drawn</h1>", {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  const namespace = () => ({
    idFromName: (name: string) => name,
    get: () => ({ fetch: async () => html(), raiseEpoch: async () => {} }),
  });
  const edge: Env = {
    ...env,
    SESSIONS: namespace() as unknown as Env["SESSIONS"],
    SHARES: namespace() as unknown as Env["SHARES"],
    SESSION_SECRET: "edge-secret",
  };

  for (const kind of ["session", "share"] as const) {
    const id = (kind === "session" ? "g" : "h").repeat(32);
    const label = await recordSession(env.DB, `site${kind}`, id, "ana", Date.now(), kind);
    const entered = await handle(
      new Request(await grantUrl("edge-secret", { label, epoch: 0 }, "editor", "rising.sh", "/")),
      edge,
    );
    const cookie = entered.headers.get("set-cookie")!.split(";")[0]!;

    const page = await handle(
      new Request(`https://${label}.rising.sh/`, {
        headers: { cookie, "sec-fetch-mode": "navigate" },
      }),
      edge,
    );
    expect(page.status).toBe(200);
    expect(page.headers.get("cache-control")).toContain("no-transform");
    expect(await page.text()).toBe("<h1>drawn</h1>");
  }
});

test("the host of a session that ended shows a person the way back, and tells a command why it failed", async () => {
  const stopped = {
    idFromName: (name: string) => name,
    get: () => ({ fetch: async () => ended() }),
  } as unknown as Env["SESSIONS"];
  const edge: Env = {
    ...env,
    SESSIONS: stopped,
    SESSION_SECRET: "edge-secret",
    UI_HOST: "lienzo.rising.sh",
  };
  const id = "d".repeat(32);
  const label = await recordSession(env.DB, "site", id, "ana", Date.now());
  const cookie = `__Host-lz-session=${await seal("edge-secret", `host:${label}:editor:0`, 60)}`;
  const send = (path: string, init: RequestInit) =>
    handle(new Request(`https://${label}.rising.sh${path}`, init), edge);

  const page = await send("/__lienzo/", { headers: { cookie, "sec-fetch-mode": "navigate" } });
  expect(page.status).toBe(410);
  expect(page.headers.get("content-type")).toStartWith("text/html");
  expect(await page.text()).toContain('href="https://lienzo.rising.sh/app"');

  const command = await send("/__lienzo/api/run", { method: "POST", headers: { cookie } });
  expect(command.status).toBe(410);
  expect(await command.text()).toContain("This session has ended");

  const proposal = await handle(
    new Request(`https://lienzo.rising.sh/sessions/${id}/proposal`, {
      method: "POST",
      headers: { authorization: "Bearer secret" },
    }),
    edge,
  );
  expect(proposal.status).toBe(410);
  expect(await proposal.text()).toContain("This session has ended");
});

test("a host the route catches by its wildcard goes on to its origin", async () => {
  const real = globalThis.fetch;
  const origin: string[] = [];
  globalThis.fetch = (async (request: Request) => {
    origin.push(request.url);

    return new URL(request.url).hostname === "nobody.rising.sh"
      ? new Response("timed out", { status: 522 })
      : new Response("origin");
  }) as unknown as typeof fetch;

  try {
    const routed: Env = { ...env, UI_HOST: "lienzo.rising.sh" };
    const get = (url: string) => worker.fetch!(new Request(url) as never, routed);

    expect(await (await get("https://cicat-db.rising.sh/x")).text()).toBe("origin");
    expect(origin).toEqual(["https://cicat-db.rising.sh/x"]);
    expect((await get("https://nobody.rising.sh/")).status).toBe(404);
    expect((await get("https://lienzo.rising.sh/manifests/" + sha)).status).toBe(401);
  } finally {
    globalThis.fetch = real;
  }
});
