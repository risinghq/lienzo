import { issueToken, loginOfToken } from "../records/db.ts";
import { api, credentialsOf, github, readToken, type AppEnv } from "../github/github.ts";
import { signedIn, type LoginEnv } from "./login.ts";
import { enroll, type MemberEnv } from "../github/members.ts";

export type AccountEnv = LoginEnv & AppEnv & MemberEnv;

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
// GitHub token: it issues its own and stores that token's hash. Anyone gets
// one, since anyone may share their own dev server.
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

  const person = await enroll(env, body.accessToken, now);
  if (!person) return new Response("GitHub did not answer. Try again.", { status: 502 });

  const label = typeof body.label === "string" ? body.label.slice(0, 80) : "lienzo cli";
  const token = await issueToken(env.DB, person.login, label, now);

  return Response.json({ token, login: person.login });
}

// Whether `login` may read `repo`, which the App's installation there can see.
// The App is installed on organizations, so installing does not by itself let
// every signed-in person open every repository.
export async function canRead(env: AccountEnv, login: string, repo: string): Promise<boolean> {
  const app = credentialsOf(env);
  const token = app ? await readToken(app, repo) : undefined;
  if (!token) return false;

  const asked = await api(
    `/repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`,
    token,
  );
  if (!asked.ok) return false;

  const { permission } = (await asked.json()) as { permission: string };

  return permission !== "none";
}
