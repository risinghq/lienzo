import { parseConfig } from "@risinghq/lienzo/config";
import { changesIn } from "../records/changed.ts";
import { SESSION_ID } from "./control.ts";
import { saveFrames, sessionById } from "../records/db.ts";
import { digestOf, dropDraft, saveDraft, type DraftPlace } from "../records/drafts.ts";
import { eventsIn, saveEvents } from "../records/events.ts";

// What a session's container holds that must outlive it: how lienzo did, the
// frames drawn, and the files changed. The container runs the project's code, so
// what it says is checked before it is kept.

export type Keeper = {
  db: D1Database;
  bucket: R2Bucket;

  // The storage of the session's own object.
  storage: DurableObjectStorage;

  // Asks the control server in the container.
  ask(path: string): Promise<Response>;
};

// The number of the newest event of the session that is saved.
const LAST_EVENT = "last-event";

// The digest of the changed files that were last kept or proposed.
const LAST_DRAFT = "last-draft";

// Saves how lienzo did since the last time.
async function keepEvents({ db, storage, ask }: Keeper, id: string): Promise<void> {
  const after = (await storage.get<number>(LAST_EVENT)) ?? 0;
  const answer = await ask(`/trace?after=${after}`);
  if (!answer.ok) return;

  const { events, last } = eventsIn(await answer.json(), Date.now());
  await saveEvents(db, id, events);
  if (last > after) await storage.put(LAST_EVENT, last);
}

// Saves the frames in the project the session was opened from. A repository
// that commits its lienzo.json keeps its own, and the control server then
// answers none.
async function keepFrames({ db, ask }: Keeper, id: string): Promise<void> {
  const answer = await ask("/settings");
  if (!answer.ok) return;

  const { settings } = (await answer.json()) as { settings: unknown };
  if (settings === null) return;

  const { frames } = parseConfig(JSON.stringify(settings));
  await saveFrames(db, id, frames);
}

// Where the session's draft goes. A session of no project has no such place.
async function placeOf(db: D1Database, id: string): Promise<DraftPlace | undefined> {
  const row = await sessionById(db, id);

  return row?.project && row.base ? { project: row.project, base: row.base } : undefined;
}

// Saves the files that were changed, when they are not the ones saved last.
async function keepDraft({ db, bucket, storage, ask }: Keeper, id: string): Promise<void> {
  const answer = await ask("/changed");
  if (!answer.ok) return;

  const { sha, changed: said } = (await answer.json()) as { sha: string; changed: unknown };
  const changed = changesIn(said);
  if (!changed) throw new Error("the session named files outside its repository");

  const digest = await digestOf(changed);
  if (digest === (await storage.get<string>(LAST_DRAFT))) return;

  const place = await placeOf(db, id);
  if (place) await saveDraft(bucket, place, { sha, changed });
  await storage.put(LAST_DRAFT, digest);
}

// Saves everything. One that fails is reported, and the others are still saved.
export async function keepAll(keeper: Keeper): Promise<void> {
  const id = await keeper.storage.get<string>(SESSION_ID);
  if (id === undefined) return;

  const saves = { events: keepEvents, frames: keepFrames, changes: keepDraft };
  await Promise.all(
    Object.entries(saves).map(async ([what, save]) => {
      try {
        await save(keeper, id);
      } catch (error) {
        console.error(`the session's ${what} were not saved`, error);
      }
    }),
  );
}

// The changes went into a pull request, so they are no draft until one of the
// files changes again.
export async function settleDraft({ db, bucket, storage }: Keeper, digest: string): Promise<void> {
  const id = await storage.get<string>(SESSION_ID);
  const place = id === undefined ? undefined : await placeOf(db, id);

  await storage.put(LAST_DRAFT, digest);
  if (place) await dropDraft(bucket, place);
}
