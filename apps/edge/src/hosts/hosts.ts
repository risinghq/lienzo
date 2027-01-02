import { ACTOR, BY_LINK, MCP, ROLE, WHO } from "@risinghq/lienzo/protocol";
import { identify, type AccountEnv } from "../people/accounts.ts";
import { ENTER, isFor, openClaim, sealClaim, type Claim, type Host } from "./claims.ts";
import { CONTROL } from "../sessions/control.ts";
import { cookieOf, localPath } from "../lib/cookies.ts";
import { hostByLabel, type Kind } from "../records/db.ts";
import { hasEnded } from "../sessions/ended.ts";
import { EPOCH } from "../lib/epoch.ts";
import { refusedOn, type HostCaller } from "./host-callers.ts";
import { joinUrl } from "./join.ts";
import { refuse } from "../lib/refuse.ts";
import { DEVELOPER } from "./relay.ts";
import { showEnded } from "../views/opening.tsx";

// The shape of a session's host label, `<name>-<4 characters>`. A host of this
// shape is a session only when the registry holds it: other sites under the
// same domain may look alike.
const LABEL = /^[a-z0-9][a-z0-9-]*-[a-z0-9]{4}$/;

const COOKIE = "__Host-lz-session";
const COOKIE_SECONDS = 8 * 60 * 60;
const AGENT_PATH = "/__lz/agent";
const AGENT_SECONDS = 8 * 60 * 60;
const SIGN_IN = "/__lz/sign-in";

type Session = Host & { id: string; kind: Kind; owner: string | null };

const objectOf = ({ kind, id }: Session) => ({ kind, id });

export type HostEnv = AccountEnv & {
  SESSIONS: DurableObjectNamespace;
  SHARES: DurableObjectNamespace;
  UI_HOST?: string;
};

// The edge answers these itself, so no object behind the host checks their epoch.
const ANSWERED_HERE = [ENTER, ROLE, AGENT_PATH, SIGN_IN];

// The session a request's host names: from the claim the request carries, or
// from the registry when it carries none. The object behind the host refuses a
// claim that was revoked.
export async function sessionOf(env: HostEnv, request: Request): Promise<Session | undefined> {
  const { hostname, pathname } = new URL(request.url);
  const [label] = hostname.split(".");
  if (hostname === env.UI_HOST || !label || !LABEL.test(label)) return undefined;

  const claimed = ANSWERED_HERE.includes(pathname)
    ? undefined
    : await claimedSession(env, request, label);

  return claimed ?? (await hostByLabel(env.DB, label)) ?? undefined;
}

async function claimedSession(
  env: HostEnv,
  request: Request,
  host: string,
): Promise<Session | undefined> {
  const token = agentToken(request);
  const sealed = token ?? cookieOf(request, COOKIE);
  if (!env.SESSION_SECRET || sealed === undefined) return undefined;

  const claim = await openClaim(env.SESSION_SECRET, token === undefined ? "host" : "agent", sealed);
  if (!claim?.object || claim.label !== host) return undefined;

  return { label: claim.label, epoch: claim.epoch, ...claim.object, owner: null };
}

// Follows a grant link: the host's own cookie takes its place.
async function enter(secret: string, session: Session, { searchParams }: URL): Promise<Response> {
  const grant = await openClaim(secret, "enter", searchParams.get("grant") ?? "");
  if (!grant || !isFor(grant, session) || grant.role === "agent") {
    return refuse(403, "this link expired");
  }

  const lasting: Claim = { ...grant, object: objectOf(session) };
  const cookie = await sealClaim(secret, "host", lasting, COOKIE_SECONDS);

  return new Response(null, {
    status: 302,
    headers: {
      location: localPath(searchParams.get("next")),
      "set-cookie": `${COOKIE}=${cookie}; Max-Age=${COOKIE_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

// The claim of the browser's cookie, when it opens this host.
async function heldClaim(secret: string, request: Request, host: Host): Promise<Claim | undefined> {
  const sealed = cookieOf(request, COOKIE);
  const claim = sealed === undefined ? undefined : await openClaim(secret, "host", sealed);

  return claim && isFor(claim, host) ? claim : undefined;
}

// Cloudflare adds its analytics script to the pages of our domain. These pages
// are the project's, so they go out as its server sent them, which also means
// uncompressed.
function asSent(answer: Response): Response {
  const isHtml = answer.headers.get("content-type")?.startsWith("text/html") ?? false;
  if (!isHtml) return answer;

  const headers = new Headers(answer.headers);
  headers.append("cache-control", "no-transform");

  return new Response(answer.body, { status: answer.status, headers });
}

// Who calls the host, or undefined for anyone it does not know.
async function callerOf(
  secret: string,
  env: HostEnv,
  request: Request,
  session: Session,
): Promise<HostCaller | undefined> {
  if (await holdsAgentToken(secret, request, session)) return { as: "agent" };

  const held = await heldClaim(secret, request, session);
  if (held) return { as: held.role === "viewer" ? "viewer" : "editor", login: held.login };

  const login = await identify(request, env);

  return login !== undefined && login === session.owner ? { as: "owner", login } : undefined;
}

const loginOf = (caller: HostCaller) => (caller.as === "agent" ? undefined : caller.login);

// What the object behind the host is told of the caller, over anything the
// request said itself.
function headersFor(caller: HostCaller, request: Request, { epoch }: Session): Headers {
  const headers = new Headers(request.headers);
  headers.delete(DEVELOPER);
  headers.delete(WHO);
  headers.set(EPOCH, String(epoch));

  // A browser is a person. The owner's CLI says for itself, since `lienzo mcp`
  // sends its commands as an agent's.
  if (caller.as === "agent") headers.set(ACTOR, "agent");
  else if (caller.as !== "owner") headers.delete(ACTOR);

  const login = loginOf(caller);
  if (caller.as !== "agent") headers.set(WHO, login ? `@${login}` : BY_LINK);

  return headers;
}

// The answer to what the page asks the edge itself: who the caller is, where
// they sign in, and how their agent connects. Undefined for any other path.
async function answerHere(
  secret: string,
  env: HostEnv,
  caller: HostCaller,
  session: Session,
  { pathname, host }: URL,
): Promise<Response | undefined> {
  const login = loginOf(caller);

  // Only a claim with no login signs in, or a claim could renew itself.
  const site = login === undefined && caller.as !== "agent" ? env.UI_HOST : undefined;

  switch (pathname) {
    case ROLE:
      return Response.json({
        role: caller.as === "viewer" ? "viewer" : "editor",
        session: session.kind === "session",
        login,
        signIn: site && SIGN_IN,
      });

    case SIGN_IN: {
      if (!site || (caller.as !== "viewer" && caller.as !== "editor")) {
        return refuse(403, "there is nothing to sign in to");
      }
      const { label, epoch } = session;

      return Response.redirect(
        await joinUrl(secret, `https://${site}`, { label, epoch, role: caller.as }),
        302,
      );
    }

    case AGENT_PATH:
      return caller.as === "owner"
        ? Response.json({ ok: true, ...(await agentAccess(secret, host, session)) })
        : refuse(403, "only the owner mints an agent token");

    default:
      return undefined;
  }
}

// Sends the request to the object behind the host: a share's room, or a
// session's container.
async function forward(
  env: HostEnv,
  session: Session,
  request: Request,
  headers: Headers,
): Promise<Response> {
  const { method, body, url } = request;
  if (session.kind === "share") {
    const room = env.SHARES.get(env.SHARES.idFromName(session.id));

    return room.fetch(new Request(url, { method, headers, body }));
  }

  const container = env.SESSIONS.get(env.SESSIONS.idFromName(session.id));
  const { pathname, search } = new URL(url);

  // The dev server accepts only the host it was started for.
  const inside = `http://localhost:8080${pathname}${search}`;

  return container.fetch(new Request(inside, { method, headers, body }));
}

// A session host's dev server runs the project's own code, so the edge asks
// who is calling before it forwards (host-callers.ts).
export async function serveSession(
  request: Request,
  env: HostEnv,
  session: Session,
): Promise<Response> {
  const secret = env.SESSION_SECRET;
  if (!secret) return refuse(501, "no login");

  const url = new URL(request.url);
  // Only the edge calls a session's control server, through `askSession`.
  if (url.pathname.startsWith(CONTROL)) return refuse(403, "the control server is not public");

  if (url.pathname === ENTER) return enter(secret, session, url);

  const caller = await callerOf(secret, env, request, session);
  if (!caller) return refuse(403, "open this session from its project page");
  const reason = refusedOn(caller, request);
  if (reason !== undefined) return refuse(403, reason);

  const answered = await answerHere(secret, env, caller, session, url);
  if (answered) return answered;

  const answer = await forward(env, session, request, headersFor(caller, request, session));
  const isPage = request.headers.get("sec-fetch-mode") === "navigate";
  if (!isPage || !hasEnded(answer)) return asSent(answer);

  return showEnded({ site: `https://${env.UI_HOST ?? url.host}` });
}

const agentToken = (request: Request) =>
  request.headers.get("authorization")?.match(/^Bearer lza_(.+)$/)?.[1];

async function holdsAgentToken(secret: string, request: Request, host: Host) {
  const token = agentToken(request);
  const claim = token === undefined ? undefined : await openClaim(secret, "agent", token);

  return claim !== undefined && isFor(claim, host);
}

// What an agent needs to work on a host: the MCP address and a token that opens
// that address alone, for hours and for this host only.
export async function agentAccess(secret: string, host: string, session: Session) {
  const { label, epoch } = session;
  const claim: Claim = { label, epoch, role: "agent", object: objectOf(session) };
  const token = await sealClaim(secret, "agent", claim, AGENT_SECONDS);

  return { mcp: `https://${host}${MCP}`, token: `lza_${token}` };
}
