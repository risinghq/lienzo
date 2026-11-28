import { cookieOf, localPath, open, seal } from "./session.ts";

export type LoginEnv = {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
};

const COOKIE = "lienzo";
const SESSION_SECONDS = 8 * 60 * 60;
const STATE_SECONDS = 10 * 60;

// Whether the request carries a session this Worker issued.
export async function signedIn(request: Request, env: LoginEnv): Promise<boolean> {
  const sealed = cookieOf(request, COOKIE);

  return Boolean(env.SESSION_SECRET && sealed && (await open(env.SESSION_SECRET, sealed)));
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

// A user may read a review when the App is installed where they can see it.
async function mayReview(code: string, env: Required<LoginEnv>): Promise<boolean> {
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
  if (!access_token) return false;

  const installations = await fetch("https://api.github.com/user/installations", {
    headers: {
      authorization: `Bearer ${access_token}`,
      accept: "application/vnd.github+json",
      "user-agent": "lienzo-edge",
    },
  });
  if (!installations.ok) return false;

  const { total_count } = (await installations.json()) as { total_count: number };

  return total_count > 0;
}

export async function finishLogin(request: Request, env: LoginEnv): Promise<Response> {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSION_SECRET) {
    return new Response("no login", { status: 501 });
  }

  const params = new URL(request.url).searchParams;
  const next = await open(env.SESSION_SECRET, params.get("state") ?? "");
  const code = params.get("code");
  if (next === undefined || !code) return new Response("login expired", { status: 400 });
  if (!(await mayReview(code, env as Required<LoginEnv>))) {
    return new Response("this GitHub account cannot see the App", { status: 403 });
  }

  const session = await seal(env.SESSION_SECRET, "reviewer", SESSION_SECONDS);

  return new Response(null, {
    status: 302,
    headers: {
      location: localPath(next),
      "set-cookie": `${COOKIE}=${session}; Max-Age=${SESSION_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}
