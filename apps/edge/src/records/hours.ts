import { withLabel } from "./db.ts";
import { LAPSE, whereOpen } from "./session-state.ts";

// A session's container is billed for every second it runs, so this module
// decides who may start one and for how long. The `sessions` table holds the
// time: a running container reports each minute, and its hours are read from
// the last report. A container that dies without a word stops counting, and
// stops holding its owner's place, once its reports lapse.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// A standard-2 container costs $0.06 an hour idle and at most $0.13 busy.
export const HOURS_PER_MONTH = 100;

// One login may use this much of it, so that no one person takes it all.
export const HOURS_PER_PERSON = 60;

export const SESSION_MAX_HOURS = 8;

const monthOf = (now: number) => {
  const date = new Date(now);

  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth());
};

export type Open = { id: string; label: string; base: string | null; project: string | null };

// Why no session may start: everyone's hours are used, this login's are, or this
// login has one open.
export type Admitted =
  | { label: string }
  | { refused: "month" }
  | { refused: "person" }
  | { refused: "open"; open: Open };

type Asked = {
  id: string;
  name: string;
  owner?: string;
  base?: string;
  project?: string;
  sha?: string;
};

// Records a session that may start, or says why it may not. One statement
// checks the limits and takes the place, so two requests at once cannot both
// pass. A `~` owner is not a login: its visitors share it, so it holds many and
// has no hours of its own.
export async function admit(db: D1Database, asked: Asked, now: number): Promise<Admitted> {
  const { id, name, owner, base, project, sha } = asked;
  const refusal = async (): Promise<Admitted | undefined> => {
    const open = owner === undefined ? null : await openSessionOf(db, owner, now);
    if (open) return { refused: "open", open };

    if ((await hoursUsed(db, now)) >= HOURS_PER_MONTH) return { refused: "month" };
    if (owner === undefined || owner.startsWith("~")) return undefined;

    return (await hoursUsed(db, now, owner)) >= HOURS_PER_PERSON
      ? { refused: "person" }
      : undefined;
  };

  return withLabel(name, async (label) => {
    const placed = await db
      .prepare(
        `INSERT INTO sessions (label, id, owner, created, seen, base, project, sha)
         SELECT ?1, ?2, ?3, ?4, ?4, ?5, ?9, ?10
         WHERE (SELECT coalesce(sum(seen - max(created, ?6)), 0) FROM sessions WHERE seen >= ?6) < ?7
           AND (
             SELECT coalesce(sum(seen - max(created, ?6)), 0) FROM sessions
             WHERE seen >= ?6 AND owner = ?3 AND owner NOT LIKE '~%'
           ) < ?11
           AND NOT EXISTS (
             SELECT 1 FROM sessions
             WHERE owner = ?3 AND owner NOT LIKE '~%' AND ${whereOpen("?8")}
           )
         ON CONFLICT DO NOTHING RETURNING label`,
      )
      .bind(
        label,
        id,
        owner ?? null,
        now,
        base ?? null,
        monthOf(now),
        HOURS_PER_MONTH * HOUR,
        now - LAPSE,
        project ?? null,
        sha ?? null,
        HOURS_PER_PERSON * HOUR,
      )
      .first<{ label: string }>();

    return placed ?? (await refusal());
  });
}

// The session that holds `owner`'s one place, if any.
export function openSessionOf(db: D1Database, owner: string, now: number): Promise<Open | null> {
  return db
    .prepare(
      `SELECT id, label, base, project FROM sessions
       WHERE owner = ?1 AND owner NOT LIKE '~%' AND ${whereOpen("?2")}`,
    )
    .bind(owner, now - LAPSE)
    .first<Open>();
}

// The hours the sessions of `owner`, or of everyone, have run in the calendar
// month of `now`, UTC.
export async function hoursUsed(db: D1Database, now: number, owner?: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT coalesce(sum(seen - max(created, ?1)), 0) AS used FROM sessions
       WHERE seen >= ?1 AND (?2 IS NULL OR owner = ?2)`,
    )
    .bind(monthOf(now), owner ?? null)
    .first<{ used: number }>();

  return (row?.used ?? 0) / HOUR;
}

export type Reported = "run" | "closed" | "expired" | "missing";

// Notes that the container of `id` still runs, and answers how it may go on.
export async function report(db: D1Database, id: string, now: number): Promise<Reported> {
  const row = await db
    .prepare("UPDATE sessions SET seen = ? WHERE id = ? RETURNING created, ended")
    .bind(now, id)
    .first<{ created: number; ended: number | null }>();

  if (!row) return "missing";
  if (row.ended !== null) return "closed";

  return now - row.created < SESSION_MAX_HOURS * HOUR ? "run" : "expired";
}

export async function recordEnd(db: D1Database, id: string, now: number): Promise<void> {
  await db
    .prepare("UPDATE sessions SET seen = ?1, ended = ?1 WHERE id = ?2 AND ended IS NULL")
    .bind(now, id)
    .run();
}

// Ends a session whose canvas did not start, and keeps the reason. One its
// owner ended meanwhile did not fail.
export async function recordFailure(db: D1Database, id: string, reason: string, now: number) {
  await db
    .prepare(
      "UPDATE sessions SET failure = ?1, seen = ?2, ended = ?2 WHERE id = ?3 AND ended IS NULL",
    )
    .bind(reason, now, id)
    .run();
}

export async function recordCanvas(db: D1Database, id: string, canvas: string): Promise<void> {
  await db
    .prepare("UPDATE sessions SET canvas = ? WHERE id = ? AND ended IS NULL")
    .bind(canvas, id)
    .run();
}
