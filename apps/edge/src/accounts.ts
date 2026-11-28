import { issueToken, loginOfToken, signUp } from "./db.ts";
import { readToken } from "./github.ts";
import { signedIn, type LoginEnv } from "./login.ts";

export type AccountEnv = LoginEnv & {
  DB: D1Database;
  GITHUB_APP_ID?: string;
  GITHUB_APP_KEY?: string;
};

const bearer = (request: Request) =>
  /^Bearer (lz_[0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];

// The GitHub login a request acts for: the browser's session cookie, or a CLI
// token `lienzo login` issued. The Worker's own TOKEN is no login.
export async function identify(
  request: Request,
  env: AccountEnv,
  now = Date.now(),
): Promise<string | undefined> {
  const cookie = await signedIn(request, env);
  if (cookie) return cookie;

  const token = bearer(request);

  return token ? loginOfToken(env.DB, token, now) : undefined;
}

const github = (path: string, authorization: string, init: RequestInit = {}) =>
  fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization,
      accept: "application/vnd.github+json",
      "user-agent": "lienzo-edge",
      "x-github-api-version": "2022-11-28",
      ...init.headers,
    },
  });

// GET /cli -> {clientId}: what `lienzo login` needs to start GitHub's device
// flow. The id is public by design.
export function cliConfig(env: LoginEnv): Response {
  return env.GITHUB_CLIENT_ID
    ? Response.json({ clientId: env.GITHUB_CLIENT_ID })
    : new Response("no login", { status: 501 });
}

// POST /cli/token {accessToken, label?} -> {token, login}
//
// The CLI runs the device flow against GitHub itself and hands over the user
// token it got. GitHub vouches that the token was issued to this App, so a
// token from any other application is refused. The Worker keeps no part of the
// GitHub token: it issues its own and stores that token's hash.
export async function exchange(
  request: Request,
  env: AccountEnv,
  now = Date.now(),
): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return new Response("no login", { status: 501 });
  }

  const body = (await request.json().catch(() => undefined)) as
    | { accessToken?: unknown; label?: unknown }
    | undefined;
  if (typeof body?.accessToken !== "string" || body.accessToken === "") {
    return new Response("accessToken is required", { status: 400 });
  }

  const basic = `Basic ${btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`)}`;
  const issued = await github(`/applications/${env.GITHUB_CLIENT_ID}/token`, basic, {
    method: "POST",
    body: JSON.stringify({ access_token: body.accessToken }),
  });
  if (!issued.ok) return new Response("GitHub does not know this token", { status: 401 });

  const { user } = (await issued.json()) as { user?: { login: string; id: number } };
  if (!user) return new Response("GitHub does not know this token", { status: 401 });

  await signUp(env.DB, user.login, user.id, now);
  const label = typeof body.label === "string" ? body.label.slice(0, 80) : "lienzo cli";
  const token = await issueToken(env.DB, user.login, label, now);

  return Response.json({ token, login: user.login });
}

// Whether `login` may read `repo`, which the App's installation there can see.
// The App is installed on organizations, so installing does not by itself let
// every signed-in person open every repository.
export async function canRead(env: AccountEnv, login: string, repo: string): Promise<boolean> {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) return false;

  const token = await readToken({ id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }, repo);
  if (!token) return false;

  const asked = await github(
    `/repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`,
    `Bearer ${token}`,
  );
  if (!asked.ok) return false;

  const { permission } = (await asked.json()) as { permission: string };

  return permission !== "none";
}
