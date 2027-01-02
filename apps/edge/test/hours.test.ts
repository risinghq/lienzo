import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { getPlatformProxy } from "wrangler";
import {
  admit,
  HOURS_PER_MONTH,
  HOURS_PER_PERSON,
  hoursUsed,
  recordEnd,
  report,
} from "../src/records/hours.ts";
import { migrate } from "./d1.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOON = Date.UTC(2026, 11, 10, 12);

const platform = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
const db = platform.env.DB;
beforeAll(() => migrate(db));
beforeEach(() => db.prepare("DELETE FROM sessions").run());
afterAll(() => platform.dispose());

const ask = (id: string, owner: string | undefined, now: number) =>
  admit(db, { id, name: "site", owner, base: "main" }, now);

test("a login holds one open session, and the sample's visitors share an owner that holds many", async () => {
  // Two clicks at once must not both pass.
  const both = await Promise.all([ask("a1", "ana", NOON), ask("a2", "ana", NOON)]);
  const refused = both.filter((answer) => "refused" in answer);
  expect(refused).toEqual([{ refused: "open", open: expect.objectContaining({ base: "main" }) }]);

  expect(await ask("b1", "bob", NOON)).toHaveProperty("label");
  expect(await ask("s1", "~sample", NOON)).toHaveProperty("label");
  expect(await ask("s2", "~sample", NOON)).toHaveProperty("label");
});

test("a place is free once the session ends, or once its container stops reporting", async () => {
  await ask("a1", "ana", NOON);
  await report(db, "a1", NOON + 4 * MINUTE);
  expect(await ask("a2", "ana", NOON + 8 * MINUTE)).toHaveProperty("refused", "open");

  await recordEnd(db, "a1", NOON + 8 * MINUTE);
  expect(await ask("a2", "ana", NOON + 8 * MINUTE)).toHaveProperty("label");

  // a2 never reports, as when its container died.
  expect(await ask("a3", "ana", NOON + 14 * MINUTE)).toHaveProperty("label");
});

test("the month's hours stop new sessions, and the next month starts from its own first minute", async () => {
  const january = Date.UTC(2027, 0, 1);
  const created = january - HOURS_PER_MONTH * HOUR;
  await ask("a1", "ana", created);

  await report(db, "a1", january - MINUTE);
  expect(await ask("b1", "bob", january - MINUTE)).toHaveProperty("label");
  await recordEnd(db, "b1", january - MINUTE);

  await report(db, "a1", january - 1);
  await ask("c1", "~sample", january - 2 * MINUTE);
  await report(db, "c1", january - 1);
  expect(await ask("d1", "dora", january - 1)).toEqual({ refused: "month" });

  await report(db, "a1", january + HOUR);
  expect(await hoursUsed(db, january + HOUR)).toBe(1);
  expect(await ask("d1", "dora", january + HOUR)).toHaveProperty("label");
});

test("a login that used its own hours opens no session, and another login still does", async () => {
  await ask("a1", "ana", NOON);
  await recordEnd(db, "a1", NOON + HOURS_PER_PERSON * HOUR - MINUTE);
  const later = NOON + HOURS_PER_PERSON * HOUR;

  await ask("a2", "ana", later);
  await recordEnd(db, "a2", later + MINUTE);

  expect(await ask("a3", "ana", later + MINUTE)).toEqual({ refused: "person" });
  expect(await ask("b1", "bob", later + MINUTE)).toHaveProperty("label");
});

test("a session may run for 8 hours, and not after it was ended", async () => {
  await ask("a1", "ana", NOON);
  expect(await report(db, "a1", NOON + 8 * HOUR - MINUTE)).toBe("run");
  expect(await report(db, "a1", NOON + 8 * HOUR)).toBe("expired");

  await ask("b1", "bob", NOON);
  await recordEnd(db, "b1", NOON + MINUTE);
  expect(await report(db, "b1", NOON + 2 * MINUTE)).toBe("closed");
  expect(await report(db, "missing", NOON + 2 * MINUTE)).toBe("missing");
  expect(await hoursUsed(db, NOON)).toBeCloseTo(8 + 2 / 60);
});
