import { identify, type AccountEnv } from "../people/accounts.ts";
import { BASE } from "@risinghq/lienzo/protocol";
import { grantUrl } from "./claims.ts";
import { hostOwnedBy, randomHex, recordSession, revokeHost, shareById } from "../records/db.ts";
import type { EpochHolder } from "../lib/epoch.ts";
import { agentAccess } from "./hosts.ts";
import { refuse } from "../lib/refuse.ts";
import { DEVELOPER } from "./relay.ts";

export type ShareEnv = AccountEnv & {
  SHARES: DurableObjectNamespace<EpochHolder>;
  SESSIONS: DurableObjectNamespace<EpochHolder>;
  UI_HOST?: string;
};

// A viewer link lasts a day. Following it sets the host's own cookie.
const LINK_SECONDS = 24 * 60 * 60;

// POST /shares: registers a share of the signed-in login's dev server and
// answers with the link a designer opens and the socket the developer connects.
export async function startShare(env: ShareEnv, request: Request): Promise<Response> {
  const owner = await identify(request, env);
  if (!owner) return refuse(401, "sign in with `lienzo login`");
  if (!env.SESSION_SECRET) return refuse(501, "no login");

  const body = (await request.json().catch(() => undefined)) as { name?: string } | undefined;
  const id = randomHex(16);
  const url = new URL(request.url);
  const label = await recordSession(env.DB, body?.name ?? "", id, owner, Date.now(), "share");
  const link = await grantUrl(
    env.SESSION_SECRET,
    { label, epoch: 0 },
    "editor",
    domainOf(url),
    "/__lienzo/",
    Date.now(),
    LINK_SECONDS,
  );

  return Response.json({
    ok: true,
    id,
    link,
    connect: `wss://${url.host}/shares/${id}/connect`,
  });
}

const domainOf = (url: URL) => url.hostname.split(".").slice(1).join(".");

// POST /hosts/<id>/revoke: ends every link, cookie and token issued for the
// host so far. The owner mints new links afterwards.
export async function revoke(env: ShareEnv, request: Request, id: string): Promise<Response> {
  const owner = await identify(request, env);
  if (!owner) return refuse(401, "sign in with `lienzo login`");

  const host = await revokeHost(env.DB, id, owner);
  if (!host) return refuse(404, "no such host of yours");

  const holders = host.kind === "share" ? env.SHARES : env.SESSIONS;
  await holders.get(holders.idFromName(id)).raiseEpoch(host.epoch);

  return Response.json({ ok: true });
}

// POST /hosts/<id>/link  body: {role}: a fresh way into the owner's session or
// share. A designer who edits (`editor`, the default) and a reviewer who only
// looks (`viewer`) get a link; an agent (`agent`) gets the MCP address and its
// token.
export async function hostLink(env: ShareEnv, request: Request, id: string): Promise<Response> {
  const owner = await identify(request, env);
  if (!owner) return refuse(401, "sign in with `lienzo login`");
  if (!env.SESSION_SECRET) return refuse(501, "no login");

  const host = await hostOwnedBy(env.DB, id, owner);
  if (!host) return refuse(404, "no such host of yours");

  const body = (await request.json().catch(() => undefined)) as { role?: string } | undefined;
  const role = body?.role ?? "editor";
  const domain = domainOf(new URL(request.url));
  if (role === "agent") {
    const access = await agentAccess(env.SESSION_SECRET, `${host.label}.${domain}`, host);

    return Response.json({ ok: true, ...access });
  }
  if (role !== "editor" && role !== "viewer") {
    return refuse(400, "role is editor, viewer or agent");
  }

  const link = await grantUrl(
    env.SESSION_SECRET,
    host,
    role,
    domain,
    BASE,
    Date.now(),
    LINK_SECONDS,
  );

  return Response.json({ ok: true, link });
}

// GET /shares/<id>/connect: the share's owner opens the socket that carries
// the viewers' requests.
export async function connectShare(env: ShareEnv, request: Request, id: string): Promise<Response> {
  const share = await shareById(env.DB, id);
  if (!share) return refuse(404, "no such share");
  if (request.headers.get("upgrade") !== "websocket") return refuse(426, "a websocket");
  if (!share.owner || (await identify(request, env)) !== share.owner) {
    return refuse(403, "this share is not yours");
  }

  const headers = new Headers(request.headers);
  headers.set(DEVELOPER, "1");

  return env.SHARES.get(env.SHARES.idFromName(id)).fetch(new Request(request.url, { headers }));
}
