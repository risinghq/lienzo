import { withLabel } from "./db.ts";

// A session's container is billed for every second it runs, so this module
// decides who may start one and for how long. The `sessions` table holds the
// time: a running container reports each minute, and its hours are read from
// the last report. A container that dies without a word stops counting, and
// stops holding its owner's place, once its reports lapse.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// A standard-2 container costs $0.06 an hour idle and at most $0.13 busy.
export const HOURS_PER_MONTH = 100;

export const SESSION_MAX_HOURS = 8;

// Longer than a cold start, which reports nothing until the container runs.
const LAPSE = 5 * MINUTE;

const monthOf = (now: number) => {
  const date = new Date(now);

  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth());
};

export type Open = { id: string; label: string; base: string | null; project: string | null };

export type Admitted = { label: string } | { refused: "month" } | { refused: "open"; open: Open };

type Asked = {
  id: string;
  name: string;
  owner?: string;
  base?: string;
  project?: string;
  sha?: string;
};

// Records a session that may start, or says why it may not. One statement
// checks both limits and takes the place, so two requests at once cannot both
// pass. A `~` owner is not a login: its visitors share it, so it holds many.
export async function admit(db: D1Database, asked: Asked, now: number): Promise<Admitted> {
  const { id, name, owner, base, project, sha } = asked;
  const refusal = async (): Promise<Admitted | undefined> => {
    const open = owner === undefined ? null : await openSessionOf(db, owner, now);
    if (open) return { refused: "open", open };

    return (await hoursUsed(db, now)) >= HOURS_PER_MONTH ? { refused: "month" } : undefined;
  };

  return withLabel(name, async (label) => {
    const placed = await db
      .prepare(
        `INSERT INTO sessions (label, id, owner, created, seen, base, project, sha)
         SELECT ?1, ?2, ?3, ?4, ?4, ?5, ?9, ?10
         WHERE (SELECT coalesce(sum(seen - max(created, ?6)), 0) FROM sessions WHERE seen >= ?6) < ?7
           AND NOT EXISTS (
             SELECT 1 FROM sessions
             WHERE owner = ?3 AND owner NOT LIKE '~%' AND ended IS NULL AND seen > ?8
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
      )
      .first<{ label: string }>();

    return placed ?? (await refusal());
  });
}

// Whether a session no longer runs: it ended, or its reports lapsed.
export const isOver = (
  { ended, seen }: { ended: number | null; seen: number | null },
  now: number,
) => ended !== null || (seen ?? 0) <= now - LAPSE;

// The session that holds `owner`'s one place, if any.
export function openSessionOf(db: D1Database, owner: string, now: number): Promise<Open | null> {
  return db
    .prepare(
      "SELECT id, label, base, project FROM sessions WHERE owner = ? AND owner NOT LIKE '~%' AND ended IS NULL AND seen > ?",
    )
    .bind(owner, now - LAPSE)
    .first<Open>();
}

// The hours every session together has run in the calendar month of `now`, UTC.
export async function hoursUsed(db: D1Database, now: number): Promise<number> {
  const row = await db
    .prepare(
      "SELECT coalesce(sum(seen - max(created, ?1)), 0) AS used FROM sessions WHERE seen >= ?1",
    )
    .bind(monthOf(now))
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
  await db.prepare("UPDATE sessions SET canvas = ? WHERE id = ?").bind(canvas, id).run();
}
