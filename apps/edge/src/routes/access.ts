import { createMiddleware } from "hono/factory";
import { identify } from "../people/accounts.ts";
import type { Env } from "./env.ts";
import { toLogin } from "../people/login.ts";
import { isMember } from "../github/members.ts";
import { refuse } from "../lib/refuse.ts";
import { showNotOpen } from "../views/signing-in.tsx";

// Who a route is for. Each route names one of these, so a request is refused
// only once its address is known.

type Reached = { Bindings: Env };

// `author` is the GitHub login a browser's cookie or a CLI token stands for.
// `isService` is a caller that holds the Worker's own token, which is no login.
export type Caller = { author?: string; isService: boolean };

type Called = { Bindings: Env; Variables: Caller };

type SignedIn = { Bindings: Env; Variables: { author: string } };

function holdsToken(request: Request, token: string): boolean {
  const given = request.headers.get("authorization") ?? "";
  const wanted = `Bearer ${token}`;
  if (token === "" || given.length !== wanted.length) return false;

  let difference = 0;
  for (let index = 0; index < wanted.length; index++) {
    difference |= given.charCodeAt(index) ^ wanted.charCodeAt(index);
  }

  return difference === 0;
}

// A session host runs a project's own code and is the same site as this one, so
// the browser sends the login cookie with a form that code submits. Its Origin
// tells it apart. The CLI sends none.
export const fromHere = createMiddleware<Reached>(async (c, next) => {
  const origin = c.req.header("origin");
  const isRead = c.req.method === "GET" || c.req.method === "HEAD";
  if (!isRead && origin !== undefined && origin !== new URL(c.req.url).origin) {
    return refuse(403, "another site cannot do this");
  }

  return next();
});

// That code could also draw a page of this host in a frame, signed in as the
// visitor is, and lead their click to one of its buttons.
export const unframed = createMiddleware<Reached>(async (c, next) => {
  await next();

  const isPage = c.res.headers.get("content-type")?.startsWith("text/html");
  if (isPage) c.header("content-security-policy", "frame-ancestors 'self'");
});

// A page of a signed-in person. It sends a visitor to sign in.
export const page = createMiddleware<SignedIn>(async (c, next) => {
  const author = await identify(c.req.raw, c.env);
  if (!author) return toLogin(c.req.raw);
  c.set("author", author);

  return next();
});

// A review, which shows the pages of the team's private repositories. The
// Worker's token may read it too.
export const reader = createMiddleware<Called>(async (c, next) => {
  if (holdsToken(c.req.raw, c.env.TOKEN)) return next();

  const login = await identify(c.req.raw, c.env);
  if (!login) return toLogin(c.req.raw);

  return (await isMember(c.env.DB, login)) ? next() : showNotOpen(login);
});

// An API call by a login or by the Worker's token.
export const caller = createMiddleware<Called>(async (c, next) => {
  const isService = holdsToken(c.req.raw, c.env.TOKEN);
  const author = await identify(c.req.raw, c.env);
  if (!isService && !author) return refuse(401, "unauthorized");
  c.set("isService", isService);
  c.set("author", author);

  return next();
});

// An API call about what a login owns, which the Worker's token cannot make.
export const owner = createMiddleware<SignedIn>(async (c, next) => {
  const author = await identify(c.req.raw, c.env);
  if (!author) {
    return holdsToken(c.req.raw, c.env.TOKEN)
      ? refuse(403, "projects belong to a signed-in login")
      : refuse(401, "unauthorized");
  }
  c.set("author", author);

  return next();
});

// An API call only the Worker's token makes.
export const service = createMiddleware<Reached>(async (c, next) =>
  holdsToken(c.req.raw, c.env.TOKEN) ? next() : refuse(401, "unauthorized"),
);
