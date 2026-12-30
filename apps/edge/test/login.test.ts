import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { getPlatformProxy } from "wrangler";
import { handle, type Env } from "../src/worker.ts";
import { localPath, open, seal } from "../src/session.ts";
import { migrate } from "./d1.ts";
import { answerAbout, TEAM } from "./people.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const platform = await getPlatformProxy<Pick<Env, "CAPTURES" | "DB">>({ persist: false });
afterAll(() => platform.dispose());
beforeAll(() => migrate(platform.env.DB));

// GitHub, where the code of a sign-in is the name of who signs in.
async function github(url: string, init?: RequestInit): Promise<Response> {
  if (!url.endsWith("/login/oauth/access_token")) return answerAbout(url, init)!;

  return Response.json({ access_token: `gho_${JSON.parse(String(init?.body)).code}` });
}

const env = {
  CAPTURES: platform.env.CAPTURES,
  DB: platform.env.DB,
  TOKEN: "secret",
  TEAM,
  GITHUB_CLIENT_ID: "cid",
  GITHUB_CLIENT_SECRET: "csecret",
  SESSION_SECRET: "session-secret",
} as unknown as Env;

const get = (path: string, headers: Record<string, string> = {}) =>
  handle(new Request(`https://ui.test${path}`, { headers }), env);

test("a sealed value opens until it expires, and a forged or altered one never opens", async () => {
  const now = Date.UTC(2026, 10, 28);
  const sealed = await seal("s", "reviewer", 60, now);

  expect(await open("s", sealed, now + 59_000)).toBe("reviewer");
  expect(await open("s", sealed, now + 61_000)).toBeUndefined();
  expect(await open("other", sealed, now)).toBeUndefined();
  expect(await open("s", sealed.replace(/\.[^.]+\./, ".Zm9yZ2Vk."), now)).toBeUndefined();
});

test("a login returns only to a path on this site", () => {
  expect([
    localPath("/review/a/b"),
    localPath("//evil.test"),
    localPath("https://evil.test"),
    localPath("/\\evil.test"),
    localPath(null),
  ]).toEqual(["/review/a/b", "/", "/", "/", "/"]);
});

test("a browser without a session is sent to sign in, signs in through GitHub, and then reads the review", async () => {
  const page = `/review/${"a".repeat(40)}/${"b".repeat(40)}`;

  const redirected = await get(page);
  const login = new URL(redirected.headers.get("location")!);
  expect([redirected.status, login.pathname, login.searchParams.get("next")]).toEqual([
    302,
    "/_cloud/login",
    page,
  ]);

  const toGitHub = await get(`${login.pathname}${login.search}`);
  const authorize = new URL(toGitHub.headers.get("location")!);
  expect([authorize.host, authorize.searchParams.get("client_id")]).toEqual(["github.com", "cid"]);
  expect(authorize.searchParams.get("redirect_uri")).toBe("https://ui.test/_cloud/callback");

  globalThis.fetch = github as unknown as typeof fetch;
  const back = await get(`/_cloud/callback?code=octo&state=${authorize.searchParams.get("state")}`);
  const cookie = back.headers.get("set-cookie")!.split(";")[0]!;

  expect([back.status, back.headers.get("location")]).toEqual([302, page]);
  expect(back.headers.get("set-cookie")).toContain("HttpOnly");
  const sealedToken = /__Host-lienzo-gh=([^;]+)/.exec(back.headers.get("set-cookie")!)![1]!;
  expect(await open("session-secret", sealedToken)).toBe("gho_octo");

  // Signed in, the review is read, here as a missing capture rather than a login.
  expect((await get(page, { cookie })).status).toBe(404);
  expect((await get(page, { cookie: "__Host-lienzo=forged" })).status).toBe(302);

  // The session names its GitHub login, and may propose an edit (here refused
  // only because this Worker has no App); a forged one may not.
  expect(await open("session-secret", cookie.slice("__Host-lienzo=".length))).toBe("octo");
  const propose = (cookie: string) =>
    handle(
      new Request("https://ui.test/proposals", { method: "POST", headers: { cookie }, body: "{}" }),
      env,
    );
  expect((await propose(cookie)).status).toBe(400);
  expect((await propose("__Host-lienzo=forged")).status).toBe(401);
  // A cookie a sibling host planted under the old name is no login.
  expect((await propose(`lienzo=${cookie.slice("__Host-lienzo=".length)}`)).status).toBe(401);
});

test("a sign-in that ends elsewhere says why and signs nobody in", async () => {
  const state = await seal("session-secret", "/", 60);
  const back = async (query: string) => {
    const page = await get(`/_cloud/callback?${query}`);
    expect(page.headers.get("set-cookie")).toBeNull();

    return [page.status, /<h1[^>]*>([^<]+)/.exec(await page.text())?.[1]];
  };

  globalThis.fetch = github as unknown as typeof fetch;
  const outside = await back(`code=zoe&state=${state}`);
  expect(outside).toEqual([403, "Hosted lienzo is not open to everyone yet"]);
  expect(await back("code=octo&state=nope")).toEqual([400, "The sign-in did not finish"]);
  expect(await back(`error=access_denied&state=${state}`)).toEqual([
    400,
    "The sign-in did not finish",
  ]);

  globalThis.fetch = (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch;
  expect(await back(`code=octo&state=${state}`)).toEqual([502, "GitHub did not answer"]);
});
