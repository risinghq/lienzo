import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { getPlatformProxy } from "wrangler";
import { handle, type Env } from "../src/worker.ts";
import { seal } from "../src/session.ts";
import { migrate } from "./d1.ts";
import { pem } from "./pem.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const platform = await getPlatformProxy<Pick<Env, "CAPTURES" | "DB">>({ persist: false });
afterAll(() => platform.dispose());
beforeAll(() => migrate(platform.env.DB));

// What the session container was told to start.
const started: Record<string, unknown>[] = [];
const sessions = {
  idFromName: (name: string) => name,
  get: () => ({
    async fetch(request: Request) {
      started.push((await request.json()) as Record<string, unknown>);

      return Response.json({ ok: true, canvas: "/__lienzo/" });
    },
  }),
} as unknown as DurableObjectNamespace;

const env = {
  CAPTURES: platform.env.CAPTURES,
  DB: platform.env.DB,
  SESSIONS: sessions,
  TOKEN: "secret",
  GITHUB_CLIENT_ID: "cid",
  GITHUB_CLIENT_SECRET: "csecret",
  SESSION_SECRET: "session-secret",
  GITHUB_APP_ID: "42",
  GITHUB_APP_KEY: (await pem()).pem,
} as unknown as Env;

const MAIN = "a".repeat(40);
const DEV = "b".repeat(40);

// acme/site: default branch main, a branch dev. ana and bob can read it, eve cannot.
function github() {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith("/applications/cid/token")) {
      const { access_token } = JSON.parse(String(init?.body));
      const login = access_token.replace("gho_", "");

      return Response.json({ user: { login, id: login.length } });
    }
    if (url.includes("/user/installations?")) return Response.json({ installations: [{ id: 7 }] });
    if (url.includes("/user/installations/7/repositories")) {
      return Response.json({
        repositories: [{ full_name: "acme/site" }, { full_name: "acme/docs" }],
      });
    }
    if (url.includes("/acme/site/git/trees/")) {
      return Response.json({
        tree: [
          "README.md",
          "web/package.json",
          "web/astro.config.mjs",
          "web/src/pages/index.astro",
          "web/src/pages/about.astro",
        ].map((path) => ({ path, type: "blob" })),
      });
    }
    if (url.endsWith("/acme/site/contents/web/package.json")) {
      return new Response(JSON.stringify({ dependencies: { astro: "5" } }));
    }
    if (url.endsWith("/acme/site/installation")) return Response.json({ id: 7 });
    if (url.endsWith("/access_tokens")) return Response.json({ token: "ghs_read" });
    if (url.endsWith("/repos/acme/site")) return Response.json({ default_branch: "main" });
    const commit = /\/acme\/site\/commits\/(.+)$/.exec(url)?.[1];
    if (commit) {
      const sha = { main: MAIN, dev: DEV }[commit];

      return sha ? Response.json({ sha }) : new Response("{}", { status: 404 });
    }
    const who = /collaborators\/([^/]+)\/permission/.exec(url)?.[1];

    return Response.json({ permission: who === "eve" ? "none" : "read" });
  }) as unknown as typeof fetch;
}

const call = (path: string, token?: string, init: RequestInit = {}) =>
  handle(
    new Request(`https://ui.test${path}`, {
      ...init,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
    env,
  );

async function signIn(login: string): Promise<string> {
  const response = await call("/cli/token", undefined, {
    method: "POST",
    body: JSON.stringify({ accessToken: `gho_${login}` }),
  });

  return ((await response.json()) as { token: string }).token;
}

test("the dashboard sends a visitor to sign in, imports a readable repo into the list, and refuses an unreadable one", async () => {
  github();
  const [ana, eve] = [await signIn("ana"), await signIn("eve")];

  const visitor = await call("/app");
  expect(visitor.status).toBe(302);
  expect(visitor.headers.get("location")).toContain("/_cloud/login?next=");

  const imported = await call("/app/import", ana, {
    method: "POST",
    body: new URLSearchParams({ repo: "acme/site", root: "web" }),
  });
  expect(imported.status).toBe(303);
  const project = new URL(imported.headers.get("location")!).pathname;
  expect(project).toMatch(/^\/project\/[0-9a-f-]{36}$/);

  const listed = await (await call("/app", ana)).text();
  expect(listed).toContain(`href="${project}"`);
  expect(listed).toContain("acme/site/web");
  expect(listed).toMatch(/<style[^>]*>[^<]+<\/style>/);

  const refused = await call("/app/import", eve, {
    method: "POST",
    body: new URLSearchParams({ repo: "acme/site" }),
  });
  expect(refused.status).toBe(403);
  expect(await refused.text()).toContain("cannot read it");
  expect(await (await call("/app", eve)).text()).not.toContain("acme/site");
});

test("a browser signed in with GitHub is offered the repositories it can import, minus the ones it already has", async () => {
  github();
  await signIn("dora");
  const cookie = async (name: string, value: string) =>
    `${name}=${await seal("session-secret", value, 60)}`;
  const headers = {
    cookie: `${await cookie("__Host-lienzo", "dora")}; ${await cookie("__Host-lienzo-gh", "gho_dora")}`,
  };
  const page = async () =>
    (await handle(new Request("https://ui.test/app", { headers }), env)).text();

  const before = await page();
  expect(before).toContain('<option value="acme/site"');
  expect(before).toContain('<option value="acme/docs"');

  await handle(
    new Request("https://ui.test/app/import", {
      method: "POST",
      headers,
      body: new URLSearchParams({ repo: "acme/site" }),
    }),
    env,
  );
  const after = await page();
  expect(after).not.toContain('<option value="acme/site"');
  expect(after).toContain('<option value="acme/docs"');
});

test("an import with no folder finds the app in the repository and stores the config it detects", async () => {
  github();
  await signIn("fay");
  const headers = { cookie: `__Host-lienzo=${await seal("session-secret", "fay", 60)}` };

  const imported = await handle(
    new Request("https://ui.test/app/import", {
      method: "POST",
      headers,
      body: new URLSearchParams({ repo: "acme/site" }),
    }),
    env,
  );
  expect(imported.status).toBe(303);
  const id = new URL(imported.headers.get("location")!).pathname.split("/").at(-1);

  const stored = (await (
    await handle(new Request(`https://ui.test/projects/${id}`, { headers }), env)
  ).json()) as { root: string; config: { output: string; frames: { path: string }[] } };
  expect(stored.root).toBe("web");
  expect(stored.config.output).toBe("dist");
  expect(stored.config.frames.map((frame) => frame.path).sort()).toEqual(["/", "/about"]);
});

const open = (id: string, ref: string, token: string) =>
  call(`/project/${id}/open`, token, { method: "POST", body: new URLSearchParams({ ref }) });

test("a project opens at its branch as a session in its folder with its stored config, and only its owner sees it", async () => {
  github();
  const [ana, bob] = [await signIn("ana"), await signIn("bob")];
  const config = { frames: [{ id: "home", path: "/" }] };
  const created = await call("/projects", ana, {
    method: "POST",
    body: JSON.stringify({ repo: "acme/site", root: "web", config }),
  });
  const { id } = (await created.json()) as { id: string };

  const visitor = await call(`/project/${id}`);
  expect(visitor.status).toBe(302);
  expect(visitor.headers.get("location")).toBe(
    `https://ui.test/_cloud/login?next=${encodeURIComponent(`/project/${id}`)}`,
  );
  expect((await call(`/project/${id}`, bob)).status).toBe(404);
  const page = await call(`/project/${id}`, ana);
  const shown = await page.text();
  expect(shown).toContain("acme/site/web");
  expect(shown).toContain("1280×800");

  const defaulted = await open(id, "", ana);
  expect(defaulted.status).toBe(303);
  const to = new URL(defaulted.headers.get("location")!);
  expect(to.pathname).toMatch(/^\/session\/[0-9a-f]{32}$/);
  expect(to.searchParams.get("canvas")).toBe("/__lienzo/");
  expect(to.searchParams.get("base")).toBe("main");
  expect(started.at(-1)).toMatchObject({
    repo: "https://github.com/acme/site",
    sha: MAIN,
    root: "web",
    config,
  });

  const branch = await open(id, "dev", ana);
  expect(started.at(-1)).toMatchObject({ sha: DEV });
  expect(new URL(branch.headers.get("location")!).searchParams.get("base")).toBe("dev");

  expect((await open(id, "nope", ana)).status).toBe(422);
  expect((await open(id, "../x y", ana)).status).toBe(422);
  expect((await open(id, "", bob)).status).toBe(404);

  const shell = await call(`${to.pathname}${to.search}`, ana);
  const text = await shell.text();
  expect(text).toMatch(
    /src="https:\/\/site-[bcdfghjkmnpqrstvwxz2-9]{4}\.test\/__lz\/enter\?grant=/,
  );
  expect(text).toContain("next=%2F__lienzo%2F");
  expect(text).toContain('data-base="main"');
  expect((await call(`${to.pathname}${to.search}`, bob)).status).toBe(404);
  expect((await call(`${to.pathname}?canvas=//evil`, ana)).status).toBe(400);
  expect((await call(to.pathname)).status).toBe(302);
});

test("a login that cannot read the repo opens no session and no proposal on it", async () => {
  github();
  const eve = await signIn("eve");
  const post = (path: string, body: unknown) =>
    call(path, eve, { method: "POST", body: JSON.stringify(body) });

  expect((await post("/sessions", { repo: "acme/site", sha: MAIN })).status).toBe(403);
  expect(
    (
      await post("/proposals", {
        repo: "acme/site",
        base: "main",
        branch: "x",
        title: "t",
        files: [{ path: "a.txt", content: "b" }],
      })
    ).status,
  ).toBe(403);
});

test("a visitor who has not signed in opens the sample without a token, and the hour's cap stops more", async () => {
  const sample = { ...env, SAMPLE: `acme/demo@${MAIN}` } as Env;
  const visit = () => handle(new Request("https://ui.test/sample", { method: "POST" }), sample);
  const before = started.length;

  const opened = await visit();
  expect(opened.status).toBe(303);
  expect(started.length).toBe(before + 1);
  expect(started.at(-1)).toMatchObject({ repo: "https://github.com/acme/demo", sha: MAIN });
  expect(started.at(-1)?.token).toBeUndefined();

  const grant = new URL(opened.headers.get("location")!);
  expect(grant.hostname).toMatch(/^demo-[a-z0-9]{4}\.test$/);
  const entered = await handle(new Request(grant), sample);
  expect(entered.status).toBe(302);
  expect(entered.headers.get("set-cookie")).toContain("__Host-lz-session=");

  const off = await handle(new Request("https://ui.test/sample", { method: "POST" }), env);
  expect(off.status).toBe(404);

  for (let more = 1; more < 20; more++) expect((await visit()).status).toBe(303);
  expect((await visit()).status).toBe(429);
}, 20_000);
