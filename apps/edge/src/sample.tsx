import { sessionById } from "./db.ts";
import { grantUrl } from "./hosts.ts";
import { startSession, type SessionEnv } from "./sessions.ts";
import { Notice, render } from "./views.tsx";

// Not a GitHub login, so no signed-in person owns a sample session.
export const SAMPLE_OWNER = "~sample";
export const SAMPLES_PER_HOUR = 20;

const PINNED = /^([\w.-]+\/[\w.-]+)@([0-9a-f]{40})$/;

export type SampleEnv = SessionEnv & {
  SESSION_SECRET?: string;
  // `owner/name@sha`: the public repository a visitor tries, at a fixed commit.
  SAMPLE?: string;
};

const notice = (text: string, status: number) => render(<Notice text={text} />, status);

async function startedThisHour(db: D1Database, now: number) {
  const row = await db
    .prepare("SELECT count(*) AS n FROM sessions WHERE owner = ? AND created > ?")
    .bind(SAMPLE_OWNER, now - 60 * 60 * 1000)
    .first<{ n: number }>();

  return row?.n ?? 0;
}

// POST /sample: starts a session of the sample repository for a visitor who has
// not signed in, and sends them to its canvas through a grant link. The session
// holds no GitHub token, so nothing it does reaches a repository.
export async function startSample(
  env: SampleEnv,
  request: Request,
  now = Date.now(),
): Promise<Response> {
  const pinned = PINNED.exec(env.SAMPLE ?? "");
  if (!pinned || !env.SESSION_SECRET) return notice("There is no sample here.", 404);
  if ((await startedThisHour(env.DB, now)) >= SAMPLES_PER_HOUR) {
    return notice("The sample is busy. Try again in a few minutes.", 429);
  }

  const { hostname } = new URL(request.url);
  const started = await startSession(env, hostname, {
    repo: pinned[1]!,
    sha: pinned[2]!,
    owner: SAMPLE_OWNER,
    isPublic: true,
  });
  if (!started.ok) return notice(started.reason, started.status);

  const session = await sessionById(env.DB, started.id);
  if (!session) return notice("The sample did not start.", 502);

  const frame = await grantUrl(
    env.SESSION_SECRET,
    session,
    "editor",
    hostname.split(".").slice(1).join("."),
    started.canvas,
    now,
  );

  return Response.redirect(frame, 303);
}
