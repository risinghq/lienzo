// The `events` table: how lienzo did in each hosted session, for the people who
// make it. `scripts/timeline.ts` reads it.

const KEPT_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

const MOST_PER_SESSION = 2_000;
const MOST_AT_ONCE = 500;
const LONGEST_NAME = 60;

// A report holds a person's words and the problems they saw.
const LONGEST_TEXT = 20_000;

const KINDS: ReadonlySet<unknown> = new Set(["command", "read", "shown", "problem", "report"]);

type Event = { at: number; n: number; kind: string; name: string; ms?: number; text?: string };

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

const listOf = (value: unknown) =>
  (Array.isArray(value) ? value.slice(0, MOST_AT_ONCE) : []) as Record<string, unknown>[];

function eventOf(given: Record<string, unknown> | null, now: number): Event | undefined {
  const { at, n, kind, name, ms, text } = given ?? {};
  if (!isCount(at) || !isCount(n) || typeof kind !== "string" || typeof name !== "string") return;

  return {
    // An event of the future would never grow old.
    at: Math.min(at, now),
    n,
    kind,
    name: name.slice(0, LONGEST_NAME),
    ms: isCount(ms) ? ms : undefined,
    text: typeof text === "string" ? text.slice(0, LONGEST_TEXT) : undefined,
  };
}

// The events in what a session's container answered. It runs the project's code,
// so what it says is checked. `last` is the number of the newest entry.
export function eventsIn(answer: unknown, now: number): { events: Event[]; last: number } {
  const { steps, entries } = (answer ?? {}) as { steps?: unknown; entries?: unknown };
  const isEvent = (event: Event | undefined) => event !== undefined;

  const taken = listOf(steps)
    .map((step) => eventOf({ ...step, kind: "start", n: 0 }, now))
    .filter(isEvent);
  const traced = listOf(entries)
    .filter((entry) => KINDS.has(entry?.kind))
    .map((entry) => eventOf(entry, now))
    .filter(isEvent);

  return { events: [...taken, ...traced], last: Math.max(0, ...traced.map(({ n }) => n)) };
}

// Adds what is not there yet. A session that says too much is heard no more.
export async function saveEvents(db: D1Database, session: string, events: Event[]): Promise<void> {
  if (events.length === 0) return;

  const add = db.prepare(
    `INSERT INTO events (session, at, n, kind, name, ms, text)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
     WHERE (SELECT count(*) FROM events WHERE session = ?1) < ${MOST_PER_SESSION}
     ON CONFLICT DO NOTHING`,
  );
  await db.batch(
    events.map(({ at, n, kind, name, ms, text }) =>
      add.bind(session, at, n, kind, name, ms ?? null, text ?? null),
    ),
  );
}

export async function dropOldEvents(db: D1Database, now: number): Promise<void> {
  await db
    .prepare("DELETE FROM events WHERE at < ?")
    .bind(now - KEPT_DAYS * DAY)
    .run();
}
