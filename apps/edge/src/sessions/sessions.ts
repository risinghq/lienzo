import type { Change } from "@risinghq/lienzo/checkout/change";
import { CONTROL, SESSION_ID } from "./control.ts";
import { randomHex } from "../records/db.ts";
import type { EpochHolder } from "../lib/epoch.ts";
import { credentialsOf, readToken, type AppEnv } from "../github/github.ts";
import {
  admit,
  HOURS_PER_PERSON,
  recordCanvas,
  recordEnd,
  recordFailure,
  type Open,
} from "../records/hours.ts";
import { isMember } from "../github/members.ts";

// The object of a hosted session: a host with a container that can be ended,
// and that is told which state of its changes went into a pull request.
export type SessionHolder = EpochHolder & {
  end(): Promise<void>;
  settle(digest: string): Promise<void>;
};

export type SessionEnv = AppEnv & {
  DB: D1Database;
  SESSIONS: DurableObjectNamespace<SessionHolder>;
};

export type Refused = { ok: false; status: number; reason: string; open?: Open };

export type Placed = { ok: true; id: string; label: string } | Refused;

export type Opened = { ok: true; canvas: string } | { ok: false; reason: string };

export type Started = { ok: true; id: string; url: string; canvas: string } | Refused;

// What a session's container checks out and serves.
export type Source = {
  repo: string;
  sha: string;

  // The project's folder in the repository, and its stored config.
  root?: string;
  config?: unknown;

  // What an earlier session of the commit left unproposed.
  changed?: Change[];

  // Clones without the App's read token, so a public repository is all the
  // session can reach.
  isPublic?: boolean;
};

export type Place = {
  repo: string;
  sha: string;

  // The login the session belongs to. The service's own token has none.
  owner?: string;

  // The branch a proposal from the session targets, and the project it is of.
  base?: string;
  project?: string;
};

// Not a GitHub login, so no signed-in person owns a sample session.
export const SAMPLE_OWNER = "~sample";

const NO_HOURS =
  "Hosted sessions have used their hours for this month. They open again on the 1st. Until then, run lienzo on your own machine.";
const YOUR_HOURS = `You have used your ${HOURS_PER_PERSON} hosted hours for this month. They start again on the 1st. Until then, run lienzo on your own machine.`;
const NOT_OPEN =
  "Hosted sessions are only for our own team for now. On your own machine, lienzo dev opens the same canvas.";
const ONE_OPEN = "You already have a session open. End it to open another.";

export const sessionObject = (env: SessionEnv, id: string) =>
  env.SESSIONS.get(env.SESSIONS.idFromName(id));

// Calls the control server of a session's container.
export function askSession(
  env: SessionEnv,
  id: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  return sessionObject(env, id).fetch(
    new Request(`http://session${CONTROL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { [SESSION_ID]: id },
    }),
  );
}

// Takes a place for a session of a repository at a commit and gives it a
// readable host, `<repo name>-<4 characters>`. No container runs yet. The host
// is no secret: the edge opens it only for the owner (see hosts.ts).
export async function placeSession(env: SessionEnv, place: Place): Promise<Placed> {
  if (!credentialsOf(env)) return { ok: false, status: 501, reason: "no GitHub App" };

  const { owner } = place;
  const isOpen = owner === undefined || owner === SAMPLE_OWNER || (await isMember(env.DB, owner));
  if (!isOpen) return { ok: false, status: 403, reason: NOT_OPEN };

  const id = randomHex(16);
  const { repo, ...asked } = place;
  const admitted = await admit(env.DB, { ...asked, id, name: repo.split("/")[1]! }, Date.now());
  if (!("refused" in admitted)) return { ok: true, id, label: admitted.label };

  if (admitted.refused === "open") {
    return { ok: false, status: 409, reason: ONE_OPEN, open: admitted.open };
  }

  return { ok: false, status: 429, reason: admitted.refused === "person" ? YOUR_HOURS : NO_HOURS };
}

// Starts the container of a placed session and waits for its canvas. Asking
// twice is harmless: the container answers both with the one canvas.
export async function openSession(env: SessionEnv, id: string, source: Source): Promise<Opened> {
  const opened = await askCanvas(env, id, source);
  if (opened.ok) {
    await recordCanvas(env.DB, id, opened.canvas);
  } else {
    await recordFailure(env.DB, id, opened.reason, Date.now());
    await endSession(env, id);
  }

  return opened;
}

async function askCanvas(env: SessionEnv, id: string, source: Source): Promise<Opened> {
  const { repo, sha, root, config, changed, isPublic = false } = source;

  try {
    const token = isPublic ? undefined : await readToken(credentialsOf(env)!, repo);
    const answer = await askSession(env, id, "/start", {
      repo: `https://github.com/${repo}`,
      sha,
      token,
      root,
      config,
      changed,
    });
    const result = (await answer.json().catch(() => undefined)) as Opened | undefined;

    return result ?? { ok: false, reason: `the session answered ${answer.status}` };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

// Places a session and waits for its canvas, for a caller with no page to wait on.
export async function startSession(
  env: SessionEnv,
  host: string,
  place: Place & Source,
): Promise<Started> {
  const { repo, sha, owner, base, project, ...how } = place;
  const placed = await placeSession(env, { repo, sha, owner, base, project });
  if (!placed.ok) return placed;

  const { id, label } = placed;
  const opened = await openSession(env, id, { repo, sha, ...how });
  if (!opened.ok) return { ok: false, status: 422, reason: opened.reason };

  const domain = host.split(".").slice(1).join(".");
  const { canvas } = opened;

  return { ok: true, id, canvas, url: `https://${label}.${domain}${canvas}` };
}

// Frees the owner's place at once, then asks the container to stop. Its draft
// is saved when this is done.
export async function endSession(env: SessionEnv, id: string): Promise<void> {
  await recordEnd(env.DB, id, Date.now());
  await sessionObject(env, id).end();
}
