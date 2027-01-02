import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { getPlatformProxy } from "wrangler";
import type { Env } from "../src/routes/env.ts";
import { handle } from "../src/worker.ts";
import { migrate } from "./d1.ts";
import { pem } from "./pem.ts";
import { answerAbout, TEAM } from "./people.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const platform = await getPlatformProxy<Pick<Env, "CAPTURES" | "DB">>({ persist: false });
afterAll(() => platform.dispose());
beforeAll(() => migrate(platform.env.DB));

const env = {
  CAPTURES: platform.env.CAPTURES,
  DB: platform.env.DB,
  TOKEN: "secret",
  TEAM,
  GITHUB_CLIENT_ID: "cid",
  GITHUB_CLIENT_SECRET: "csecret",
  SESSION_SECRET: "session-secret",
  GITHUB_APP_ID: "42",
  GITHUB_APP_KEY: (await pem()).pem,
} as unknown as Env;

// GitHub as the Worker sees it: `ana` owns a token, and may read acme/site
// only. Anyone else has no permission there.
function github(readable: Record<string, string> = { ana: "admin" }) {
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith("/applications/cid/token")) {
      const { access_token } = JSON.parse(String(init?.body));
      return access_token === "gho_ana"
        ? Response.json({ user: { login: "ana", id: 1 } })
        : new Response("{}", { status: 404 });
    }
    const about = answerAbout(url, init);
    if (about) return about;
    if (url.endsWith("/acme/site/installation")) return Response.json({ id: 7 });
    if (url.endsWith("/access_tokens")) return Response.json({ token: "ghs_read" });
    if (url.endsWith("/installation")) return new Response("{}", { status: 404 });
    const who = /collaborators\/([^/]+)\/permission/.exec(url)?.[1];
    return Response.json({ permission: readable[who ?? ""] ?? "none" });
  }) as unknown as typeof fetch;
}

const call = (path: string, init: RequestInit = {}, token?: string) =>
  handle(
    new Request(`https://ui.test${path}`, {
      ...init,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
    env,
  );

const post = (path: string, body: unknown, token?: string) =>
  call(path, { method: "POST", body: JSON.stringify(body) }, token);

async function signIn(accessToken = "gho_ana"): Promise<string> {
  const response = await post("/cli/token", { accessToken, label: "laptop" });
  expect(response.status).toBe(200);

  return ((await response.json()) as { token: string }).token;
}

test("lienzo login: the CLI learns the client id, and trades a GitHub token for its own only when GitHub vouches for it", async () => {
  github();

  expect(await (await call("/cli")).json()).toEqual({ clientId: "cid" });

  const rejected = await post("/cli/token", { accessToken: "gho_other" });
  expect(rejected.status).toBe(401);
  expect((await post("/cli/token", {})).status).toBe(400);

  const accepted = await post("/cli/token", { accessToken: "gho_ana" });
  const { token, login } = (await accepted.json()) as { token: string; login: string };
  expect(login).toBe("ana");
  expect(token).toMatch(/^lz_[0-9a-f]{64}$/);
  expect((await call("/projects", {}, token)).status).toBe(200);
  expect((await call("/projects", {}, `lz_${"0".repeat(64)}`)).status).toBe(401);
});

test("a project is created for a login that can read the repo, found again by repo and folder, and shown to its owner only", async () => {
  github({ ana: "admin", bob: "read" });
  const ana = await signIn();

  const created = await post(
    "/projects",
    { repo: "acme/site", root: "web", config: { frames: [{ id: "home", path: "/" }] } },
    ana,
  );
  expect(created.status).toBe(200);
  const { id, url } = (await created.json()) as { id: string; url: string };
  expect(url).toBe(`https://ui.test/project/${id}`);

  const again = await post("/projects", { repo: "acme/site", root: "web" }, ana);
  expect(((await again.json()) as { id: string }).id).toBe(id);

  const listed = (await (await call("/projects", {}, ana)).json()) as { id: string }[];
  expect(listed.map((project) => project.id)).toEqual([id]);
  expect((await call(`/projects/${id}`, {}, ana)).status).toBe(200);

  const bob = await signInAs("bob");
  expect((await call(`/projects/${id}`, {}, bob)).status).toBe(404);
  expect(await (await call("/projects", {}, bob)).json()).toEqual([]);
});

// A second login: GitHub vouches for `gho_<name>` as that name.
async function signInAs(name: string): Promise<string> {
  const earlier = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) =>
    url.endsWith("/applications/cid/token")
      ? Response.json({ user: { login: name, id: 2 } })
      : earlier(url, init)) as unknown as typeof fetch;
  const token = await signIn(`gho_${name}`);
  globalThis.fetch = earlier;

  return token;
}

test.each([
  ["a repo that is not OWNER/NAME", { repo: "site" }, 400],
  ["a folder that climbs out of the repo", { repo: "acme/site", root: "../x" }, 400],
  ["a config lienzo rejects", { repo: "acme/site", config: { frames: "no" } }, 400],
  ["a repo the App is not installed on", { repo: "acme/gone" }, 403],
])("a project is refused for %s", async (_name, body, status) => {
  github();
  const ana = await signIn();

  expect((await post("/projects", body, ana)).status).toBe(status);
});

test("a login that cannot read the repo does not get a project on it", async () => {
  github({ ana: "none" });
  const ana = await signIn();

  expect((await post("/projects", { repo: "acme/site" }, ana)).status).toBe(403);
});

test("projects need a login: the Worker's own token has none", async () => {
  expect((await call("/projects", {}, "secret")).status).toBe(403);
  expect((await call("/projects")).status).toBe(401);
});
