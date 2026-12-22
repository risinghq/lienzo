import { identify, type AccountEnv } from "./accounts.ts";
import { randomHex, recordSession, revokeHost, shareById } from "./db.ts";
import type { EpochHolder } from "./epoch.ts";
import { grantUrl } from "./hosts.ts";
import { DEVELOPER } from "./relay.ts";

export type ShareEnv = AccountEnv & {
  SHARES: DurableObjectNamespace<EpochHolder>;
  SESSIONS: DurableObjectNamespace<EpochHolder>;
  UI_HOST?: string;
};

const refuse = (status: number, message: string) => new Response(message, { status });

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

// POST /shares/<id>/link  body: {role}: a fresh link to the share, for a
// designer who edits (`editor`, the default) or a reviewer who only looks
// (`viewer`).
export async function shareLink(env: ShareEnv, request: Request, id: string): Promise<Response> {
  const owner = await identify(request, env);
  const share = await shareById(env.DB, id);
  if (!share || !owner || share.owner !== owner) return refuse(404, "no such share of yours");
  if (!env.SESSION_SECRET) return refuse(501, "no login");

  const body = (await request.json().catch(() => undefined)) as { role?: string } | undefined;
  const role = body?.role ?? "editor";
  if (role !== "editor" && role !== "viewer") return refuse(400, "role is editor or viewer");

  const link = await grantUrl(
    env.SESSION_SECRET,
    share,
    role,
    domainOf(new URL(request.url)),
    "/__lienzo/",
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
