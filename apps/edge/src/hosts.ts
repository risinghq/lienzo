import { identify, type AccountEnv } from "./accounts.ts";
import { sessionByLabel, type Kind } from "./db.ts";
import { DEVELOPER } from "./relay.ts";
import { cookieOf, localPath, open, seal } from "./session.ts";

// The shape of a session's host label, `<name>-<4 characters>`. A host of this
// shape is a session only when the registry holds it: other sites under the
// same domain may look alike.
const LABEL = /^[a-z0-9][a-z0-9-]*-[a-z0-9]{4}$/;

const ENTER = "/__lz/enter";
const COOKIE = "__Host-lz-session";
const GRANT_SECONDS = 60;
const COOKIE_SECONDS = 8 * 60 * 60;

export type HostEnv = AccountEnv & {
  SESSIONS: DurableObjectNamespace;
  SHARES: DurableObjectNamespace;
  UI_HOST?: string;
};

// The label of the session a hostname names, if the registry has it.
export async function sessionOfHost(env: HostEnv, hostname: string) {
  const [label] = hostname.split(".");
  if (hostname === env.UI_HOST || !label || !LABEL.test(label)) return undefined;

  return (await sessionByLabel(env.DB, label)) ?? undefined;
}

// A link that opens `label` once for whoever follows it, for a minute. The
// signed-in shell puts it in the frame it shows.
export function grantUrl(
  secret: string,
  label: string,
  domain: string,
  canvas: string,
  now = Date.now(),
  seconds = GRANT_SECONDS,
): Promise<string> {
  return seal(secret, `enter:${label}`, seconds, now).then((grant) => {
    const url = new URL(`https://${label}.${domain}${ENTER}`);
    url.searchParams.set("grant", grant);
    url.searchParams.set("next", canvas);

    return url.toString();
  });
}

const refuse = (status: number, message: string) => new Response(message, { status });

// A session host's dev server runs the project's own code, so the edge asks
// who is calling before it forwards. Three callers may pass: a browser holding
// the host's cookie, which a grant link gave it; the session's owner, signed in
// with a CLI token, as an agent is; and nobody else.
export async function serveSession(
  request: Request,
  env: HostEnv,
  session: { label: string; id: string; owner: string | null; kind: Kind },
): Promise<Response> {
  const secret = env.SESSION_SECRET;
  if (!secret) return refuse(501, "no login");

  const url = new URL(request.url);
  if (url.pathname === ENTER) {
    const granted = await open(secret, url.searchParams.get("grant") ?? "");
    if (granted !== `enter:${session.label}`) return refuse(403, "this link expired");

    const cookie = await seal(secret, `host:${session.label}`, COOKIE_SECONDS);

    return new Response(null, {
      status: 302,
      headers: {
        location: localPath(url.searchParams.get("next")),
        "set-cookie": `${COOKIE}=${cookie}; Max-Age=${COOKIE_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  const sealed = cookieOf(request, COOKIE);
  const holdsCookie =
    sealed !== undefined && (await open(secret, sealed)) === `host:${session.label}`;
  const owner = holdsCookie ? undefined : await identify(request, env);
  if (!holdsCookie && !(session.owner && owner === session.owner)) {
    return refuse(403, "open this session from its project page");
  }

  if (session.kind === "share") {
    if (request.headers.get("upgrade") !== null) return refuse(501, "not relayed");
    const headers = new Headers(request.headers);
    headers.delete(DEVELOPER);

    return env.SHARES.get(env.SHARES.idFromName(session.id)).fetch(
      new Request(request.url, { method: request.method, headers, body: request.body }),
    );
  }

  const container = env.SESSIONS.get(env.SESSIONS.idFromName(session.id));

  // The dev server accepts only the host it was started for.
  return container.fetch(new Request(`http://localhost:8080${url.pathname}${url.search}`, request));
}
