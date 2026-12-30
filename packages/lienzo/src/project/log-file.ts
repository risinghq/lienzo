// The log of a project between runs of its dev server, in one SQLite file of
// lienzo's state folder.
import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { Entry, Happened, Log, Texts } from "./log.ts";
import { stateFolder } from "./state.ts";

// Far more than the work between two commits.
const MOST_ENTRIES = 5_000;
const MOST_PICTURES = 200;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS entry (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    time INTEGER NOT NULL,
    happened TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS text (key TEXT PRIMARY KEY, body BLOB NOT NULL) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS picture (
    entry INTEGER NOT NULL,
    who TEXT NOT NULL,
    view TEXT NOT NULL,
    png BLOB NOT NULL,
    PRIMARY KEY (entry, who)
  );
`;

type EntryRow = { id: number; time: number; happened: string };
type PictureRow = { entry: number; who: string; view: string };

// A picture of the page a step was made on, as this kind of visitor sees it.
export type StepPicture<View> = { entry: number; who: string; view: View };

export type LogFile<View> = Log & {
  pictures(): StepPicture<View>[];
  keepPicture(picture: StepPicture<View>, png: Uint8Array): void;
  pngOf(entry: number, who: string): Uint8Array | undefined;
};

function keysIn(entry: Entry): string[] {
  if (entry.kind === "canvas") return [entry.before, entry.after];
  if (!("touched" in entry)) return [];

  return entry.touched.flatMap(({ from, to }) => [from, to]).filter((key) => key !== null);
}

function opened(file: string): Database {
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { create: true, strict: true });
  // It holds the project's source, so other users of the machine cannot read it.
  chmodSync(file, 0o600);

  db.run("PRAGMA busy_timeout = 2000");
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA synchronous = NORMAL");
  db.run(SCHEMA);

  return db;
}

function dropOld(db: Database) {
  db.query(
    "DELETE FROM entry WHERE id <= (SELECT id FROM entry ORDER BY id DESC LIMIT 1 OFFSET ?)",
  ).run(MOST_ENTRIES);
  // A point someone named is one they mean to look at again.
  db.query(
    `DELETE FROM picture
      WHERE entry <= (SELECT entry FROM picture ORDER BY entry DESC LIMIT 1 OFFSET ?)
        AND entry NOT IN (
          SELECT json_extract(happened, '$.of') FROM entry
          WHERE json_extract(happened, '$.kind') = 'name'
        )`,
  ).run(MOST_PICTURES);
}

function readEntries(db: Database): Entry[] {
  const rows = db.query<EntryRow, []>("SELECT id, time, happened FROM entry ORDER BY id").all();

  return rows.map(({ id, time, happened }) => ({
    ...(JSON.parse(happened) as Happened),
    id,
    time,
  }));
}

// The texts that only dropped entries named.
function dropLoose(db: Database, known: Entry[]) {
  const named = new Set(known.flatMap(keysIn));
  const drop = db.query("DELETE FROM text WHERE key = ?");

  for (const { key } of db.query<{ key: string }, []>("SELECT key FROM text").all()) {
    if (!named.has(key)) drop.run(key);
  }
}

export function logFile<View>(root: string): LogFile<View> {
  const db = opened(path.join(stateFolder(root), "history.db"));

  const known = db
    .transaction(() => {
      dropOld(db);
      const entries = readEntries(db);
      dropLoose(db, entries);

      return entries;
    })
    .immediate();

  const addText = db.query("INSERT OR IGNORE INTO text (key, body) VALUES (?, ?)");
  const addEntry = db.query("INSERT INTO entry (time, happened) VALUES (?, ?)");
  const addPicture = db.query(
    "INSERT OR REPLACE INTO picture (entry, who, view, png) VALUES (?, ?, ?, ?)",
  );
  const text = db.query<{ body: Uint8Array }, [string]>("SELECT body FROM text WHERE key = ?");
  const picture = db.query<{ png: Uint8Array }, [number, string]>(
    "SELECT png FROM picture WHERE entry = ? AND who = ?",
  );

  const keep = db.transaction((happened: Happened, time: number, texts: Texts) => {
    for (const [key, body] of texts) addText.run(key, Bun.zstdCompressSync(body));

    return Number(addEntry.run(time, JSON.stringify(happened)).lastInsertRowid);
  });

  return {
    known,
    keep: (happened, time, texts) => keep.immediate(happened, time, texts),

    textOf(key) {
      const found = text.get(key);
      return found ? Bun.zstdDecompressSync(found.body) : undefined;
    },

    pictures: () =>
      db
        .query<PictureRow, []>("SELECT entry, who, view FROM picture")
        .all()
        .map(({ entry, who, view }) => ({ entry, who, view: JSON.parse(view) as View })),

    keepPicture({ entry, who, view }, png) {
      addPicture.run(entry, who, JSON.stringify(view), png);
    },

    pngOf: (entry, who) => picture.get(entry, who)?.png,
  };
}
