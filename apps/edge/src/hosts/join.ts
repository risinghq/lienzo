import { BASE } from "@risinghq/lienzo/protocol";
import { identify, type AccountEnv } from "../people/accounts.ts";
import { grantUrl, openClaim, sealClaim, type Claim } from "./claims.ts";
import { toLogin } from "../people/login.ts";
import { showExpired, showJoin } from "../views/join.tsx";

// How someone who opened a canvas by a link puts their GitHub account to it. The
// login belongs to the host of the pages and the canvas's own host cannot read
// it, so the browser goes there with the claim it holds, and comes back with the
// same claim and a login.

export const JOIN = "/join";

const CLAIM = "as";
const JOIN_SECONDS = 10 * 60;

// Where the holder of `claim` goes to sign in.
export async function joinUrl(secret: string, site: string, claim: Claim): Promise<string> {
  const url = new URL(JOIN, site);
  url.searchParams.set(CLAIM, await sealClaim(secret, "join", claim, JOIN_SECONDS));

  return url.toString();
}

// Asks `login` before the canvas learns who they are. It runs a project's own
// code, which can send a browser here by itself.
async function askToJoin(secret: string, address: URL, login: string): Promise<Response> {
  const claim = await openClaim(secret, "join", address.searchParams.get(CLAIM) ?? "");
  if (!claim) return showExpired();

  const { label, epoch, role } = claim;
  const domain = address.hostname.split(".").slice(1).join(".");
  const host = { label, epoch, login };
  const link = await grantUrl(secret, host, role, domain, BASE, Date.now(), JOIN_SECONDS);

  return showJoin({ login, link, canvas: `https://${label}.${domain}${BASE}` });
}

// GET /join?as=<claim>
export async function joinPage(env: AccountEnv, request: Request): Promise<Response> {
  if (!env.SESSION_SECRET) return new Response("no login", { status: 501 });
  const login = await identify(request, env);
  if (!login) return toLogin(request);

  return askToJoin(env.SESSION_SECRET, new URL(request.url), login);
}

// The same page for a person GitHub just named and the service does not sign in,
// or undefined when `next` leads elsewhere. Anyone may follow a link, so anyone
// may put their name to it.
export async function joinOnly(
  env: AccountEnv,
  request: Request,
  login: string,
  next: string,
): Promise<Response | undefined> {
  const address = new URL(next, request.url);
  if (!env.SESSION_SECRET || address.pathname !== JOIN) return undefined;

  return askToJoin(env.SESSION_SECRET, address, login);
}
