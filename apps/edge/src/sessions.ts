import { CONTROL, SESSION_ID } from "./control.ts";
import { randomHex } from "./db.ts";
import type { EpochHolder } from "./epoch.ts";
import { readToken } from "./github.ts";
import { admit, recordCanvas, recordEnd, type Open } from "./hours.ts";

// The object of a hosted session: a host with a container that can be ended.
export type SessionHolder = EpochHolder & { end(): Promise<void> };

export type SessionEnv = {
  DB: D1Database;
  SESSIONS: DurableObjectNamespace<SessionHolder>;
  GITHUB_APP_ID?: string;
  GITHUB_APP_KEY?: string;
};

export type Started =
  | { ok: true; id: string; label: string; url: string; canvas: string }
  | { ok: false; status: number; reason: string; open?: Open };

export type Wanted = {
  repo: string;
  sha: string;

  // The login the session belongs to. The service's own token has none.
  owner?: string;

  // The branch a proposal from the session targets.
  base?: string;

  // The project's folder in the repository, and its stored config.
  root?: string;
  config?: unknown;

  // Clones without the App's read token, so a public repository is all the
  // session can reach.
  isPublic?: boolean;
};

const NO_HOURS =
  "Hosted sessions have used their hours for this month. They open again on the 1st. Until then, run lienzo on your own machine.";
const ONE_OPEN = "You already have a session open. End it to open another.";

// Calls the control server of a session's container.
export function askSession(
  env: SessionEnv,
  id: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const container = env.SESSIONS.get(env.SESSIONS.idFromName(id));

  return container.fetch(
    new Request(`http://session${CONTROL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { [SESSION_ID]: id },
    }),
  );
}

// Starts a container for a repository at a commit and gives it a readable host,
// `<repo name>-<4 characters>`. The host is no secret: the edge opens it only
// for the owner (see hosts.ts).
export async function startSession(
  env: SessionEnv,
  host: string,
  wanted: Wanted,
): Promise<Started> {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) {
    return { ok: false, status: 501, reason: "no GitHub App" };
  }

  const { repo, sha, owner, base, root, config, isPublic = false } = wanted;
  const token = isPublic
    ? undefined
    : await readToken({ id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }, repo);

  const id = randomHex(16);
  const name = repo.split("/")[1]!;
  const place = await admit(env.DB, { id, name, owner, base }, Date.now());
  if ("refused" in place) {
    return place.refused === "open"
      ? { ok: false, status: 409, reason: ONE_OPEN, open: place.open }
      : { ok: false, status: 429, reason: NO_HOURS };
  }

  const project = { repo: `https://github.com/${repo}`, sha, token, root, config };
  const canvas = await openCanvas(env, id, project);
  if (typeof canvas !== "string") {
    await endSession(env, id);

    return { ok: false, status: 422, reason: canvas.reason };
  }
  await recordCanvas(env.DB, id, canvas);

  const { label } = place;
  const domain = host.split(".").slice(1).join(".");

  return { ok: true, id, label, canvas, url: `https://${label}.${domain}${canvas}` };
}

// The path of the canvas the container opened, or why it opened none.
async function openCanvas(
  env: SessionEnv,
  id: string,
  project: unknown,
): Promise<string | { reason: string }> {
  try {
    const answer = await askSession(env, id, "/start", project);
    const result = (await answer.json().catch(() => undefined)) as
      | { ok: true; canvas: string }
      | { ok: false; reason: string }
      | undefined;
    if (result?.ok) return result.canvas;

    return { reason: result?.reason ?? `the session answered ${answer.status}` };
  } catch (error) {
    return { reason: error instanceof Error ? error.message : String(error) };
  }
}

// Frees the owner's place at once, then asks the container to stop.
export async function endSession(env: SessionEnv, id: string): Promise<void> {
  await recordEnd(env.DB, id, Date.now());
  await env.SESSIONS.get(env.SESSIONS.idFromName(id)).end();
}
