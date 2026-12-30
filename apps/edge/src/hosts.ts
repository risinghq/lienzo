import { MIRROR_PATH } from "@risinghq/lienzo/mirror/transport";
import { ACTOR, MCP, ROLE, SAY } from "@risinghq/lienzo/protocol";
import { identify, type AccountEnv } from "./accounts.ts";
import { CONTROL } from "./control.ts";
import { sessionByLabel, type Kind } from "./db.ts";
import { hasEnded } from "./ended.ts";
import { EPOCH } from "./epoch.ts";
import { refuse } from "./refuse.ts";
import { DEVELOPER } from "./relay.ts";
import { cookieOf, localPath, open, seal } from "./session.ts";
import { showEnded } from "./views/opening.tsx";

// The shape of a session's host label, `<name>-<4 characters>`. A host of this
// shape is a session only when the registry holds it: other sites under the
// same domain may look alike.
const LABEL = /^[a-z0-9][a-z0-9-]*-[a-z0-9]{4}$/;

const ENTER = "/__lz/enter";
const COOKIE = "__Host-lz-session";
const GRANT_SECONDS = 60;
const COOKIE_SECONDS = 8 * 60 * 60;
const AGENT_PATH = "/__lz/agent";
const AGENT_SECONDS = 8 * 60 * 60;
const READS = ["GET", "HEAD"];

// What a claim lets its holder do on a host. An editor runs commands. A viewer
// only reads. An agent reaches the MCP endpoint and nothing else.
export type Role = "editor" | "viewer" | "agent";

const ROLES: readonly string[] = ["editor", "viewer", "agent"];

type Host = { label: string; epoch: number };

type Session = Host & { id: string; kind: Kind; owner: string | null };

const claim = (kind: string, host: Host, role: Role) =>
  `${kind}:${host.label}:${role}:${host.epoch}`;

// A claim used on many requests also names the object behind the host, so none
// of them has to ask the registry for it.
const lastingClaim = (kind: string, session: Session, role: Role) =>
  `${claim(kind, session, role)}:${session.kind}:${session.id}`;

// The role a sealed claim of `kind` grants on `host`. A claim for another
// host, or issued before the host's last revocation, grants none.
async function roleOf(
  secret: string,
  sealed: string,
  kind: string,
  host: Host,
): Promise<Role | undefined> {
  const [found, label, role, epoch] = ((await open(secret, sealed)) ?? "").split(":");
  if (found !== kind || label !== host.label || Number(epoch) !== host.epoch) return undefined;

  return ROLES.includes(role!) ? (role as Role) : undefined;
}

export type HostEnv = AccountEnv & {
  SESSIONS: DurableObjectNamespace;
  SHARES: DurableObjectNamespace;
  UI_HOST?: string;
};

// The edge answers these itself, so no object behind the host checks their epoch.
const ANSWERED_HERE = [ENTER, ROLE, AGENT_PATH];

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

  const opened = (await open(env.SESSION_SECRET, sealed)) ?? "";
  const [use, label, , epoch, kind, id] = opened.split(":");
  if (use !== (token === undefined ? "host" : "agent") || label !== host || !id) return undefined;

  return { label, epoch: Number(epoch), kind: kind as Kind, id, owner: null };
}

// A link that opens `label` once for whoever follows it, for a minute. The
// signed-in shell puts it in the frame it shows.
export function grantUrl(
  secret: string,
  host: Host,
  role: Role,
  domain: string,
  canvas: string,
  now = Date.now(),
  seconds = GRANT_SECONDS,
): Promise<string> {
  const { label } = host;

  return seal(secret, claim("enter", host, role), seconds, now).then((grant) => {
    const url = new URL(`https://${label}.${domain}${ENTER}`);
    url.searchParams.set("grant", grant);
    url.searchParams.set("next", canvas);

    return url.toString();
  });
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

  if (url.pathname === ENTER) {
    const role = await roleOf(secret, url.searchParams.get("grant") ?? "", "enter", session);
    if (role !== "editor" && role !== "viewer") return refuse(403, "this link expired");

    const cookie = await seal(secret, lastingClaim("host", session, role), COOKIE_SECONDS);

    return new Response(null, {
      status: 302,
      headers: {
        location: localPath(url.searchParams.get("next")),
        "set-cookie": `${COOKIE}=${cookie}; Max-Age=${COOKIE_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  const headers = new Headers(request.headers);
  headers.delete(DEVELOPER);
  headers.set(EPOCH, String(session.epoch));

  const sealed = cookieOf(request, COOKIE);
  const held = sealed === undefined ? undefined : await roleOf(secret, sealed, "host", session);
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
    const says = request.method === "POST" && url.pathname === SAY;
    if (held === "viewer" && !READS.includes(request.method) && !says) {
      return refuse(403, "a viewer cannot change anything");
    }
    if (held === "viewer" && url.pathname === MCP) return refuse(403, "a viewer has no agent");
    if (held === "viewer" && isUpgrade && url.pathname !== MIRROR_PATH) {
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

    if (url.pathname === ROLE) {
      return Response.json({ role: held ?? "editor", session: session.kind === "session" });
    }

    if (url.pathname === AGENT_PATH) {
      if (held) return refuse(403, "only the owner mints an agent token");

      return Response.json({ ok: true, ...(await agentAccess(secret, url.host, session)) });
    }
  }

  if (session.kind === "share") {
    return env.SHARES.get(env.SHARES.idFromName(session.id)).fetch(
      new Request(request.url, { method: request.method, headers, body: request.body }),
    );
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
  if (!isPage || !hasEnded(answer)) return answer;

  return showEnded({ site: `https://${env.UI_HOST ?? url.host}` });
}

const agentToken = (request: Request) =>
  request.headers.get("authorization")?.match(/^Bearer lza_(.+)$/)?.[1];

async function holdsAgentToken(secret: string, request: Request, host: Host) {
  const token = agentToken(request);

  return token !== undefined && (await roleOf(secret, token, "agent", host)) === "agent";
}

// What an agent needs to work on a host: the MCP address and a token that opens
// that address alone, for hours and for this host only.
export async function agentAccess(secret: string, host: string, session: Session) {
  const token = await seal(secret, lastingClaim("agent", session, "agent"), AGENT_SECONDS);

  return { mcp: `https://${host}${MCP}`, token: `lza_${token}` };
}
