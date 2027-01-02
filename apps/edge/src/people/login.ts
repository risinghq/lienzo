import { cookieOf, localPath, open, seal } from "../lib/cookies.ts";
import { enroll, type MemberEnv } from "../github/members.ts";
import { showNoAnswer, showNotOpen, showUnfinished } from "../views/signing-in.tsx";

export type LoginEnv = {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
};

// A session host runs a project's own code under rising.sh, so it can set a
// cookie for every host there. The `__Host-` prefix makes the browser refuse
// any cookie of this name that names a Domain, so a sibling host cannot plant
// a login for this one.
const COOKIE = "__Host-lienzo";
const TOKEN_COOKIE = "__Host-lienzo-gh";
const SESSION_SECONDS = 8 * 60 * 60;
const STATE_SECONDS = 10 * 60;

// The GitHub login of the session this Worker issued, or undefined.
export async function signedIn(request: Request, env: LoginEnv): Promise<string | undefined> {
  const sealed = cookieOf(request, COOKIE);

  return env.SESSION_SECRET && sealed ? open(env.SESSION_SECRET, sealed) : undefined;
}

// The user's GitHub token from the sign-in, or undefined. It lets the
// dashboard list the repositories the person can reach, and lasts as long as
// the login.
export async function githubToken(request: Request, env: LoginEnv): Promise<string | undefined> {
  const sealed = cookieOf(request, TOKEN_COOKIE);

  return env.SESSION_SECRET && sealed ? open(env.SESSION_SECRET, sealed) : undefined;
}

// Where the sign-in returns to. A form's address answers no GET, so a form sent
// after the login expired returns to the page that held it.
function returnPath(request: Request): string {
  const here = new URL(request.url);
  if (request.method === "GET" || request.method === "HEAD") return here.pathname + here.search;

  const referer = request.headers.get("referer") ?? "";
  if (!referer.startsWith(`${here.origin}/`)) return "/app";

  return localPath(new URL(referer).pathname);
}

export function toLogin(request: Request): Response {
  const login = new URL("/_cloud/login", request.url);
  login.searchParams.set("next", returnPath(request));

  return Response.redirect(login.toString(), request.method === "POST" ? 303 : 302);
}

// Sends the browser to GitHub, and back to `next` once it has signed in.
export async function startLogin(
  request: Request,
  env: LoginEnv,
  next: string | null,
): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID || !env.SESSION_SECRET)
    return new Response("no login", { status: 501 });

  const here = new URL(request.url);
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", `${here.origin}/_cloud/callback`);
  authorize.searchParams.set(
    "state",
    await seal(env.SESSION_SECRET, localPath(next), STATE_SECONDS),
  );

  return Response.redirect(authorize.toString(), 302);
}

const cookieFor = (name: string, value: string, seconds: number) =>
  `${name}=${value}; Max-Age=${seconds}; Path=/; HttpOnly; Secure; SameSite=Lax`;

// POST /_cloud/logout: forgets the login in this browser.
export function logout(request: Request): Response {
  const headers = new Headers({ location: new URL("/", request.url).toString() });
  for (const name of [COOKIE, TOKEN_COOKIE]) headers.append("set-cookie", cookieFor(name, "", 0));

  return new Response(null, { status: 303, headers });
}

// The GitHub token of the person GitHub sent back with `code`.
async function redeem(code: string, env: LoginEnv): Promise<string | undefined> {
  const exchanged = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });
  const { access_token } = (await exchanged.json().catch(() => ({}))) as { access_token?: string };

  return access_token;
}

// What a person who is no member may still do at `next` with their name, if
// anything.
type Unsigned = (login: string, next: string) => Promise<Response | undefined>;

// GET /_cloud/callback: where GitHub sends the browser back. Only a member is
// signed in here.
export async function finishLogin(
  request: Request,
  env: LoginEnv & MemberEnv,
  unsigned: Unsigned,
): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSION_SECRET) {
    return new Response("no login", { status: 501 });
  }

  const params = new URL(request.url).searchParams;
  const next = await open(env.SESSION_SECRET, params.get("state") ?? "");
  const code = params.get("code");
  if (next === undefined || !code) return showUnfinished();

  const token = await redeem(code, env);
  const person = token && (await enroll(env, token));
  if (!person) return showNoAnswer();
  if (!person.isMember) {
    return (await unsigned(person.login, localPath(next))) ?? showNotOpen(person.login);
  }

  const headers = new Headers({ location: localPath(next) });
  for (const [name, value] of [
    [COOKIE, person.login],
    [TOKEN_COOKIE, token],
  ] as const) {
    const sealed = await seal(env.SESSION_SECRET, value, SESSION_SECONDS);
    headers.append("set-cookie", cookieFor(name, sealed, SESSION_SECONDS));
  }

  return new Response(null, { status: 302, headers });
}
