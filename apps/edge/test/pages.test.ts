import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { getPlatformProxy } from "wrangler";
import type { Env } from "../src/routes/env.ts";
import { seal } from "../src/lib/cookies.ts";
import { draftCommit, saveDraft } from "../src/records/drafts.ts";
import { handle } from "../src/worker.ts";
import { migrate } from "./d1.ts";
import { pem } from "./pem.ts";
import { answerAbout, TEAM } from "./people.ts";

const platform = await getPlatformProxy<Pick<Env, "CAPTURES" | "DB">>({ persist: false });
afterAll(() => platform.dispose());
beforeAll(() => migrate(platform.env.DB));

// What GitHub answers to someone with no login who asks for the App.
let appStatus = 200;

// What the session containers were told to start, which were ended, and how the
// next one answers its start.
const started: Record<string, unknown>[] = [];
const ended: string[] = [];
const opens = { ok: true, canvas: "/__lienzo/" };
let answer: unknown = opens;
let step: unknown = null;
const sessions = {
  idFromName: (name: string) => name,
  get: (id: string) => ({
    async fetch(request: Request) {
      if (request.method === "GET") return Response.json({ step });

      started.push((await request.json()) as Record<string, unknown>);

      return Response.json(answer);
    },
    async end() {
      ended.push(id);
    },
  }),
} as unknown as DurableObjectNamespace;

const env = {
  CAPTURES: platform.env.CAPTURES,
  DB: platform.env.DB,
  SESSIONS: sessions,
  TOKEN: "secret",
  TEAM,
  GITHUB_CLIENT_ID: "cid",
  GITHUB_CLIENT_SECRET: "csecret",
  SESSION_SECRET: "session-secret",
  GITHUB_APP_ID: "42",
  GITHUB_APP_KEY: (await pem()).pem,
} as unknown as Env;

const MAIN = "a".repeat(40);
const DEV = "b".repeat(40);
const HEADS: Record<string, string> = { main: MAIN, dev: DEV, "fix/menu": DEV };

const refOf = (name: string) => ({
  name,
  target: {
    messageHeadline: `work on ${name}`,
    committedDate: "2026-12-01T00:00:00Z",
    author: null,
  },
  associatedPullRequests: { nodes: name === "dev" ? [{ number: 7, title: "A new menu" }] : [] },
});

const listed = (name: string) => ({ full_name: name, private: false, pushed_at: null });

const TREES: Record<string, string[]> = {
  "acme/site": [
    "README.md",
    "web/package.json",
    "web/astro.config.mjs",
    "web/src/pages/index.astro",
    "web/src/pages/about.astro",
  ],
  "acme/docs": ["README.md"],
  "acme/many": [
    "apps/web/package.json",
    "apps/web/astro.config.mjs",
    "apps/admin/package.json",
    "apps/admin/astro.config.mjs",
  ],
};

// GitHub, where eve can read nothing and everyone else can read all of acme.
async function github(url: string, init?: RequestInit): Promise<Response> {
  if (url.endsWith("/applications/cid/token")) {
    const { access_token } = JSON.parse(String(init?.body));
    const login = access_token.replace("gho_", "");

    return Response.json({ user: { login, id: login.length } });
  }
  const about = answerAbout(url, init);
  if (about) return about;
  if (url.endsWith("/apps/lienzo-rising")) return new Response("{}", { status: appStatus });
  if (url.includes("/user/installations/7/repositories")) {
    const repositories = Object.keys(TREES).map(listed);

    return Response.json({ total_count: repositories.length, repositories });
  }
  if (url.endsWith("/graphql")) {
    const { search } = JSON.parse(String(init?.body)).variables;
    const nodes = Object.keys(HEADS).filter((name) => name.includes(search));
    const refs = { totalCount: nodes.length, nodes: nodes.map(refOf) };

    return Response.json({ data: { repository: { defaultBranchRef: refOf("main"), refs } } });
  }
  if (url.endsWith("/installation")) return Response.json({ id: 7 });
  if (url.endsWith("/access_tokens")) return Response.json({ token: "ghs_read" });

  const who = /collaborators\/([^/]+)\/permission/.exec(url)?.[1];
  if (who) return Response.json({ permission: who === "eve" ? "none" : "read" });

  const [, repo = "", path = ""] = /\/repos\/([^/]+\/[^/]+)(.*)$/.exec(url) ?? [];
  if (path.startsWith("/git/trees/")) {
    return Response.json({ tree: TREES[repo]!.map((file) => ({ path: file, type: "blob" })) });
  }
  if (path.endsWith("/package.json")) {
    return Response.json({ scripts: { dev: "", start: "" }, dependencies: { astro: "5" } });
  }
  const head = HEADS[path.replace("/git/ref/heads/", "")];
  if (head) return Response.json({ object: { sha: head } });

  return new Response("{}", { status: 404 });
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = github as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  answer = opens;
});

const call = (path: string, token?: string, init: RequestInit = {}) =>
  handle(
    new Request(`https://ui.test${path}`, {
      ...init,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
    env,
  );

const send = (path: string, token: string, form: Record<string, string> = {}) =>
  call(path, token, { method: "POST", body: new URLSearchParams(form) });

const read = async (path: string, token: string) => (await call(path, token)).text();

const pathOf = (response: Response) => new URL(response.headers.get("location")!).pathname;

async function signIn(login: string): Promise<string> {
  const response = await call("/cli/token", undefined, {
    method: "POST",
    body: JSON.stringify({ accessToken: `gho_${login}` }),
  });

  return ((await response.json()) as { token: string }).token;
}

async function addSite(token: string): Promise<string> {
  const added = await send("/app/new", token, { repo: "acme/site" });
  expect(added.status).toBe(303);

  return pathOf(added).split("/").at(-1)!;
}

type Stored = {
  hosts: string[];
  root: string;
  config: { dev: string; install?: string; output: string; frames: { id: string; path: string }[] };
};

const storedOf = async (id: string, token: string) =>
  (await (await call(`/projects/${id}`, token)).json()) as Stored;

const open = (id: string, branch: string, token: string, end = "") =>
  send(`/project/${id}/open`, token, { branch, end });

// Opens a branch and runs the start its page asks for. Answers the page's path.
async function run(id: string, branch: string, token: string, end = ""): Promise<string> {
  const opened = await open(id, branch, token, end);
  expect(opened.status).toBe(303);
  const page = pathOf(opened);
  await send(`${page}/start`, token);

  return page;
}

const idOf = (page: string) => page.split("/").at(-1)!;

test("a repository is added with the app found in it, listed, and refused to who cannot read it", async () => {
  const [ana, eve] = [await signIn("ana"), await signIn("eve")];

  const visitor = await call("/app");
  expect(visitor.status).toBe(302);
  expect(visitor.headers.get("location")).toContain("/_cloud/login?next=");

  const id = await addSite(ana);
  const { root, config } = await storedOf(id, ana);
  expect(root).toBe("web");
  expect(config.output).toBe("dist");
  expect(config.frames.map((frame) => frame.path).sort()).toEqual(["/", "/about"]);
  expect(await read("/app", ana)).toContain(`href="/project/${id}"`);

  const refused = await send("/app/new", eve, { repo: "acme/site" });
  expect(refused.status).toBe(403);
  expect(await refused.text()).toContain("cannot read it");
  expect(await read("/app", eve)).not.toContain(id);
});

test("a repository with several apps asks which, and one with none says so", async () => {
  const many = await signIn("mia");

  const asked = await send("/app/new", many, { repo: "acme/many" });
  expect(asked.status).toBe(200);
  const choices = await asked.text();
  expect(choices).toContain('name="root" value="apps/web"');
  expect(choices).toContain('name="root" value="apps/admin"');

  const chosen = await send("/app/new", many, { repo: "acme/many", root: "apps/admin" });
  expect((await storedOf(idOf(pathOf(chosen)), many)).root).toBe("apps/admin");

  const none = await send("/app/new", many, { repo: "acme/docs" });
  expect(none.status).toBe(422);
  expect(await none.text()).toContain("No app was found in acme/docs");
});

// The page as a browser signed in with GitHub sees it.
async function browse(path: string, login: string): Promise<Response> {
  const cookie = async (name: string, value: string) =>
    `${name}=${await seal("session-secret", value, 60)}`;
  const headers = {
    cookie: `${await cookie("__Host-lienzo", login)}; ${await cookie("__Host-lienzo-gh", `gho_${login}`)}`,
  };

  return handle(new Request(`https://ui.test${path}`, { headers }), env);
}

test("adding a project offers the repositories of one account, and a way to install on another", async () => {
  await signIn("dora");

  const acme = await (await browse("/app", "dora")).text();
  expect(acme).toContain(`name="repo" value="acme/site"`);
  expect(acme).toContain(`name="repo" value="acme/docs"`);
  expect(acme).toContain("settings/installations/7");

  // Her own account comes with the way to install the App on it.
  expect(acme).toContain(`href="/app/new?account=dora"`);
  const own = await (await browse("/app/new?account=dora", "dora")).text();
  expect(own).toContain("installations/new/permissions?target_id=4");
  expect(own).not.toContain(`name="repo"`);

  // GitHub returns from an installation with its id.
  const back = await (await browse("/app/new?installation_id=7", "dora")).text();
  expect(back).toContain(`name="repo" value="acme/site"`);
});

test("while the App is private, no page links to an installation GitHub would refuse", async () => {
  await signIn("dora");
  appStatus = 404;

  const own = await (await browse("/app/new?account=dora", "dora")).text();
  expect(own).toContain("cannot be installed on dora yet");
  expect(own).not.toContain("installations/new");

  // What is installed already still opens.
  const acme = await (await browse("/app/new?account=acme", "dora")).text();
  expect(acme).toContain(`name="repo" value="acme/site"`);
  expect(acme).not.toContain("installations/new");

  appStatus = 200;
});

test("a person outside the team signs in on the command line and opens no hosted session", async () => {
  const zoe = await signIn("zoe");
  const id = await addSite(zoe);

  const refused = await open(id, "main", zoe);
  expect(refused.status).toBe(403);
  expect(await refused.text()).toContain("only for our own team");
  expect((await call(`/review/${MAIN}/${DEV}`, zoe)).status).toBe(403);
});

test("only the owner names the sites a project's sessions may reach", async () => {
  const [eva, bob] = [await signIn("eva"), await signIn("bob")];
  const id = await addSite(eva);
  const hostsOf = async () => (await storedOf(id, eva)).hosts;
  const allow = (hosts: string, token = eva) => send(`/project/${id}/network`, token, { hosts });
  expect(await hostsOf()).toEqual([]);

  const saved = await allow(
    "https://API.example.com/v1/rates\r\ncdn.example.com\r\ncdn.example.com",
  );
  expect(saved.status).toBe(303);
  expect(await hostsOf()).toEqual(["api.example.com", "cdn.example.com"]);

  // An address, this computer, a pattern and a number that reads as an address.
  for (const refused of ["10.0.0.1", "localhost", "*.example.com", "2130706433", "[::1]"]) {
    const answer = await allow(`fine.example.com\n${refused}`);
    expect(answer.status).toBe(400);
    expect(await answer.text()).toContain("fine.example.com");
  }
  expect((await allow("bob.example.com", bob)).status).toBe(404);
  expect(await hostsOf()).toEqual(["api.example.com", "cdn.example.com"]);

  await allow("");
  expect(await hostsOf()).toEqual([]);
});

test("settings change the commands and leave the frames, and adding the repository again keeps them", async () => {
  const [lea, bob] = [await signIn("lea"), await signIn("bob")];
  const id = await addSite(lea);
  const { config: before } = await storedOf(id, lea);

  const saved = await send(`/project/${id}/settings`, lea, { dev: "start", install: "make" });
  expect(saved.status).toBe(303);
  expect((await storedOf(id, lea)).config).toEqual({ ...before, dev: "start", install: "make" });

  expect(await addSite(lea)).toBe(id);
  expect((await storedOf(id, lea)).config).toMatchObject({ dev: "start", install: "make" });

  await send(`/project/${id}/settings`, lea, { dev: "start", install: "" });
  expect((await storedOf(id, lea)).config).toEqual({ ...before, dev: "start" });

  // Only the owner changes or removes a project.
  expect((await send(`/project/${id}/settings`, bob, { dev: "x" })).status).toBe(404);
  expect((await send(`/project/${id}/remove`, bob)).status).toBe(404);
  expect((await storedOf(id, lea)).config.dev).toBe("start");

  expect(pathOf(await send(`/project/${id}/remove`, lea))).toBe("/app");
  expect((await call(`/project/${id}`, lea)).status).toBe(404);
});

test("a project lists its branches to its owner, and searches the ones it does not list", async () => {
  const [ana, bob] = [await signIn("ana"), await signIn("bob")];
  const id = await addSite(ana);

  const visitor = await call(`/project/${id}`);
  expect(visitor.headers.get("location")).toBe(
    `https://ui.test/_cloud/login?next=${encodeURIComponent(`/project/${id}`)}`,
  );
  expect((await call(`/project/${id}`, bob)).status).toBe(404);

  const page = await read(`/project/${id}`, ana);
  for (const name of Object.keys(HEADS)) expect(page).toContain(`name="branch" value="${name}"`);
  expect(page).toContain("A new menu");

  const found = await read(`/project/${id}?q=fix`, ana);
  expect(found).toContain('name="branch" value="fix/menu"');
  expect(found).not.toContain('name="branch" value="dev"');
});

test("a branch opens on a page that starts its container, and only its owner sees it", async () => {
  const [ana, bob] = [await signIn("ana"), await signIn("bob")];
  const id = await addSite(ana);
  const { config } = await storedOf(id, ana);
  const before = started.length;

  expect((await open(id, "nope", ana)).status).toBe(422);
  expect((await open(id, "../x y", ana)).status).toBe(422);
  expect((await open(id, "main", bob)).status).toBe(404);

  const opened = await open(id, "fix/menu", ana);
  expect(opened.status).toBe(303);
  const page = pathOf(opened);
  expect(page).toMatch(/^\/session\/[0-9a-f]{32}$/);
  expect(started.length).toBe(before);
  expect(await read(page, ana)).toContain("Opening fix/menu");

  expect((await send(`${page}/start`, bob)).status).toBe(404);
  expect(started.length).toBe(before);
  await send(`${page}/start`, ana);
  expect(started.at(-1)).toMatchObject({
    repo: "https://github.com/acme/site",
    sha: DEV,
    root: "web",
    config,
  });

  const shell = await read(page, ana);
  expect(shell).toMatch(
    /src="https:\/\/site-[bcdfghjkmnpqrstvwxz2-9]{4}\.test\/__lz\/enter\?grant=/,
  );
  expect(shell).toContain("next=%2F__lienzo%2F");
  expect(shell).toContain('data-base="fix/menu"');
  expect((await call(page, bob)).status).toBe(404);
  expect((await call(page)).status).toBe(302);
  await send(`${page}/end`, ana);
});

test("a login with a session open returns to it, or opens another branch by ending it", async () => {
  const [gus, hal] = [await signIn("gus"), await signIn("hal")];
  const [project, other] = [await addSite(gus), await addSite(hal)];
  const page = await run(project, "main", gus);
  const first = idOf(page);

  expect(pathOf(await open(project, "main", gus))).toBe(page);
  expect(await read(`/project/${project}`, gus)).toContain(`href="${page}"`);

  const busy = await open(project, "dev", gus);
  expect(busy.status).toBe(409);
  const text = await busy.text();
  expect(text).toContain(`href="${page}"`);
  expect(text).toContain(`name="end" value="${first}"`);
  expect(text).toContain('name="branch" value="dev"');

  const running = started.length;
  const refused = await call("/sessions", gus, {
    method: "POST",
    body: JSON.stringify({ repo: "acme/site", sha: MAIN }),
  });
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ ok: false, open: first });
  expect(started.length).toBe(running);

  // Another login's `end` leaves the session alone.
  expect((await open(other, "main", hal, first)).status).toBe(303);
  const end = (token: string) => call(`/sessions/${first}/end`, token, { method: "POST" });
  expect((await end(hal)).status).toBe(403);
  expect((await send(`${page}/end`, hal)).status).toBe(404);
  expect(ended).not.toContain(first);

  const second = await run(project, "dev", gus, first);
  expect(ended).toContain(first);

  const ending = await call(`/sessions/${idOf(second)}/end`, gus, { method: "POST" });
  expect(await ending.json()).toEqual({ ok: true });
  expect((await open(project, "main", gus)).status).toBe(303);
});

test("a session that cannot start says why on its page and leaves its owner's place free", async () => {
  const ivy = await signIn("ivy");
  const project = await addSite(ivy);

  answer = { ok: false, reason: "the install failed" };
  const page = await run(project, "main", ivy);
  expect(await read(page, ivy)).toContain("the install failed");
  expect(ended).toContain(idOf(page));

  expect((await open(project, "main", ivy)).status).toBe(303);
});

test("a branch with unproposed changes opens with them at their commit, until they are discarded", async () => {
  const [amy, bob] = [await signIn("amy"), await signIn("bob")];
  const project = await addSite(amy);
  const place = { project, base: "main" };
  const made = "c".repeat(40);
  const changed = [{ path: "web/src/pages/index.astro", content: "<h1>New</h1>" }];
  const keep = () => saveDraft(platform.env.CAPTURES, place, { sha: made, changed });
  const discard = (token: string) => send(`/project/${project}/discard`, token, { branch: "main" });
  const offer = "Changes you did not propose";

  await keep();
  expect(await read(`/project/${project}`, amy)).toContain(offer);
  const page = await run(project, "main", amy);
  expect(started.at(-1)).toMatchObject({ sha: made, changed });
  await send(`${page}/end`, amy);

  expect((await discard(bob)).status).toBe(404);
  expect(await draftCommit(platform.env.CAPTURES, place)).toBe(made);
  expect((await discard(amy)).status).toBe(303);
  expect(await read(`/project/${project}`, amy)).not.toContain(offer);

  // Changes that stop a session from starting can be given up from its page.
  await keep();
  answer = { ok: false, reason: "the install failed" };
  const failed = await run(project, "main", amy);
  expect(await read(failed, amy)).toContain("Discard the changes and open");

  answer = opens;
  const fresh = await send(`/project/${project}/open`, amy, { branch: "main", fresh: "1" });
  await send(`${pathOf(fresh)}/start`, amy);
  expect(started.at(-1)).toMatchObject({ sha: MAIN });
  expect(started.at(-1)).not.toHaveProperty("changed");
  await send(`${pathOf(fresh)}/end`, amy);
});

test("a starting session tells its owner the step it is on, and nothing its container made up", async () => {
  const lea = await signIn("lea");
  const page = pathOf(await open(await addSite(lea), "main", lea));
  const asked = async () => (await call(`${page}/step`, lea)).json();

  step = "install";
  expect(await asked()).toEqual({ step: "install" });
  expect((await call(`${page}/step`, await signIn("max"))).status).toBe(404);

  step = "<script>";
  expect(await asked()).toEqual({ step: null });
});

test("a session cancelled while it starts has ended, and did not fail", async () => {
  const kim = await signIn("kim");
  const project = await addSite(kim);
  const page = pathOf(await open(project, "main", kim));

  // The container was stopped under the start, which then reports it.
  answer = { ok: false, reason: "the container stopped" };
  const starting = send(`${page}/start`, kim);
  const cancelled = await send(`${page}/end`, kim);
  await starting;

  expect(pathOf(cancelled)).toBe(`/project/${project}`);
  expect((await call(page, kim)).status).toBe(410);
});

test("signing out clears both cookies", async () => {
  const out = await call("/_cloud/logout", undefined, { method: "POST" });

  expect(out.status).toBe(303);
  const cookies = out.headers.get("set-cookie");
  expect(cookies).toMatch(/__Host-lienzo=;[^,]*Max-Age=0/);
  expect(cookies).toMatch(/__Host-lienzo-gh=;[^,]*Max-Age=0/);
});

test("no session opens once the month's hours are used", async () => {
  const joe = await signIn("joe");
  const project = await addSite(joe);
  const date = new Date();
  const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth());
  await env.DB.prepare(
    "INSERT INTO sessions (label, id, created, seen, ended) VALUES ('used', 'used', ?1, ?2, ?2)",
  )
    .bind(month, month + 100 * 3_600_000)
    .run();

  const refused = await open(project, "main", joe);
  await env.DB.prepare("DELETE FROM sessions WHERE id = 'used'").run();

  expect(refused.status).toBe(429);
  expect(await refused.text()).toContain("used their hours for this month");
});

test("a login that cannot read the repo opens no session and no proposal on it", async () => {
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
