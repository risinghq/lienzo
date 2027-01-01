import { MIRROR_PATH } from "@risinghq/lienzo/mirror/transport";
import { ACTOR, BY_LINK, MCP, ROLE, SAY, WHO } from "@risinghq/lienzo/protocol";
import { identify, type AccountEnv } from "./accounts.ts";
import { ENTER, isFor, openClaim, sealClaim, type Claim, type Host } from "./claims.ts";
import { CONTROL } from "./control.ts";
import { sessionByLabel, type Kind } from "./db.ts";
import { hasEnded } from "./ended.ts";
import { EPOCH } from "./epoch.ts";
import { joinUrl } from "./join.ts";
import { refuse } from "./refuse.ts";
import { DEVELOPER } from "./relay.ts";
import { cookieOf, localPath } from "./session.ts";
import { showEnded } from "./views/opening.tsx";

// The shape of a session's host label, `<name>-<4 characters>`. A host of this
// shape is a session only when the registry holds it: other sites under the
// same domain may look alike.
const LABEL = /^[a-z0-9][a-z0-9-]*-[a-z0-9]{4}$/;

const COOKIE = "__Host-lz-session";
const COOKIE_SECONDS = 8 * 60 * 60;
const AGENT_PATH = "/__lz/agent";
const AGENT_SECONDS = 8 * 60 * 60;
const SIGN_IN = "/__lz/sign-in";
const READS = ["GET", "HEAD"];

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

  return claimed ?? (await sessionByLabel(env.DB, label)) ?? undefined;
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

// A session host's dev server runs the project's own code, so the edge asks
// who is calling before it forwards. Three callers may pass: a browser holding
// the host's cookie, which a grant link gave it; the session's owner, signed in
// with a CLI token, as an agent is; and nobody else.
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

  const headers = new Headers(request.headers);
  headers.delete(DEVELOPER);
  headers.delete(WHO);
  headers.set(EPOCH, String(session.epoch));

  const held = await heldClaim(secret, request, session);
  const agent = await holdsAgentToken(secret, request, session);
  const isUpgrade = request.headers.get("upgrade") !== null;

  if (agent) {
    if (isUpgrade) return refuse(403, "an agent opens no socket");
    // A token for agents opens the MCP endpoint and nothing else on the host.
    if (url.pathname !== MCP) return refuse(403, "an agent token opens only the MCP endpoint");
    headers.set(ACTOR, "agent");
  } else {
    const owner = held ? undefined : await identify(request, env);
    const isOwner = session.owner !== null && owner === session.owner;
    if (!held && !isOwner) return refuse(403, "open this session from its project page");

    // A viewer reads the page and cannot send a command, whatever the path. They
    // only say where they point, for the others at the canvas.
    const isViewer = held?.role === "viewer";
    const says = request.method === "POST" && url.pathname === SAY;
    if (isViewer && !READS.includes(request.method) && !says) {
      return refuse(403, "a viewer cannot change anything");
    }
    if (isViewer && url.pathname === MCP) return refuse(403, "a viewer has no agent");
    if (isViewer && isUpgrade && url.pathname !== MIRROR_PATH) {
      return refuse(403, "a viewer opens no socket of the page");
    }

    // Every session is a subdomain of one site, so the browser sends this
    // host's cookie with what another session's page asks of it.
    const origin = request.headers.get("origin");
    const isRead = READS.includes(request.method) && !isUpgrade;
    if (held && !isRead && origin !== null && origin !== url.origin) {
      return refuse(403, "another site cannot use this session");
    }

    // A browser is a person. The owner's CLI says for itself, since `lienzo
    // mcp` sends its commands as an agent's.
    if (held) headers.delete(ACTOR);

    const login = held ? held.login : owner;
    headers.set(WHO, login ? `@${login}` : BY_LINK);
    const canSignIn = !login && env.UI_HOST !== undefined;

    if (url.pathname === ROLE) {
      return Response.json({
        role: held?.role ?? "editor",
        session: session.kind === "session",
        login,
        signIn: canSignIn ? SIGN_IN : undefined,
      });
    }

    // Only a claim with no login signs in, or a claim could renew itself.
    if (url.pathname === SIGN_IN) {
      if (!held || !canSignIn) return refuse(403, "there is nothing to sign in to");

      return Response.redirect(await joinUrl(secret, `https://${env.UI_HOST}`, held), 302);
    }

    if (url.pathname === AGENT_PATH) {
      if (held) return refuse(403, "only the owner mints an agent token");

      return Response.json({ ok: true, ...(await agentAccess(secret, url.host, session)) });
    }
  }

  if (session.kind === "share") {
    const room = env.SHARES.get(env.SHARES.idFromName(session.id));
    const { method, body } = request;

    return asSent(await room.fetch(new Request(request.url, { method, headers, body })));
  }

  const container = env.SESSIONS.get(env.SESSIONS.idFromName(session.id));

  // The dev server accepts only the host it was started for.
  const answer = await container.fetch(
    new Request(`http://localhost:8080${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: request.body,
    }),
  );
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
