import type { Config } from "@risinghq/lienzo/config";

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)));

export type Project = {
  id: string;
  owner: string;
  repo: string;
  root: string;
  config: Config;
};

type Row = Omit<Project, "config"> & { config: string };

const projectOf = (row: Row): Project => ({ ...row, config: JSON.parse(row.config) });

export async function signUp(db: D1Database, login: string, githubId: number, now: number) {
  await db
    .prepare(
      "INSERT INTO users (login, github_id, created) VALUES (?, ?, ?) ON CONFLICT (login) DO UPDATE SET github_id = excluded.github_id",
    )
    .bind(login, githubId, now)
    .run();
}

// A new CLI token for `login`, returned once. D1 keeps only its hash.
export async function issueToken(
  db: D1Database,
  login: string,
  label: string,
  now: number,
): Promise<string> {
  const token = `lz_${randomHex(32)}`;
  await db
    .prepare("INSERT INTO tokens (hash, login, label, created) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), login, label, now)
    .run();

  return token;
}

export async function loginOfToken(
  db: D1Database,
  token: string,
  now: number,
): Promise<string | undefined> {
  const found = await db
    .prepare("UPDATE tokens SET last_used = ? WHERE hash = ? RETURNING login")
    .bind(now, await sha256(token))
    .first<{ login: string }>();

  return found?.login;
}

// Registers the project, or replaces the config of the owner's project of the
// same repo and folder, so a second `lienzo link` is not a second project.
export async function saveProject(
  db: D1Database,
  project: Omit<Project, "id">,
  now: number,
): Promise<string> {
  const found = await db
    .prepare(
      "INSERT INTO projects (id, owner, repo, root, config, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (owner, repo, root) DO UPDATE SET config = excluded.config RETURNING id",
    )
    .bind(
      crypto.randomUUID(),
      project.owner,
      project.repo,
      project.root,
      JSON.stringify(project.config),
      now,
    )
    .first<{ id: string }>();

  return found!.id;
}

export async function projectsOf(db: D1Database, owner: string): Promise<Project[]> {
  const { results } = await db
    .prepare("SELECT id, owner, repo, root, config FROM projects WHERE owner = ? ORDER BY created")
    .bind(owner)
    .all<Row>();

  return results.map(projectOf);
}

export async function findProject(db: D1Database, id: string): Promise<Project | undefined> {
  const row = await db
    .prepare("SELECT id, owner, repo, root, config FROM projects WHERE id = ?")
    .bind(id)
    .first<Row>();

  return row ? projectOf(row) : undefined;
}

// A `session` runs in a container; a `share` is a developer's own dev server,
// reached through the relay.
export type Kind = "session" | "share";

export type SessionRow = {
  label: string;
  id: string;
  owner: string | null;
  kind: Kind;
  epoch: number;

  // Both are null for a share. hours.ts writes them for a session.
  canvas: string | null;
  base: string | null;
};

const COLUMNS = "label, id, owner, kind, epoch, canvas, base";

// No vowels, so a label spells no word.
const LABEL_CHARS = "bcdfghjkmnpqrstvwxz23456789";

// A host label for a session of `name`: the name, then four characters that
// keep two sessions of one project apart.
export function labelFor(name: string): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24)
      .replace(/-+$/, "") || "session";
  const tail = [...crypto.getRandomValues(new Uint8Array(4))]
    .map((byte) => LABEL_CHARS[byte % LABEL_CHARS.length])
    .join("");

  return `${slug}-${tail}`;
}

// Runs `place` with a fresh label for `name`, and again with another while it
// answers nothing, as it does when the label is taken.
export async function withLabel<T>(
  name: string,
  place: (label: string) => Promise<T | undefined>,
): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const placed = await place(labelFor(name));
    if (placed !== undefined) return placed;
  }

  throw new Error("no free session label");
}

// Records a host under a fresh label and returns the label. A session that is
// to run a container goes through `admit` (hours.ts) instead.
export async function recordSession(
  db: D1Database,
  name: string,
  id: string,
  owner: string | undefined,
  now: number,
  kind: Kind = "session",
): Promise<string> {
  return withLabel(name, async (label) => {
    const placed = await db
      .prepare(
        "INSERT INTO sessions (label, id, owner, created, kind) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING label",
      )
      .bind(label, id, owner ?? null, now, kind)
      .first<{ label: string }>();

    return placed?.label;
  });
}

export function sessionByLabel(db: D1Database, label: string): Promise<SessionRow | null> {
  return db
    .prepare(`SELECT ${COLUMNS} FROM sessions WHERE label = ?`)
    .bind(label)
    .first<SessionRow>();
}

// The container session of `id`; a share is not one, so a page that asks a
// container never starts one for a share's id.
export function sessionById(db: D1Database, id: string): Promise<SessionRow | null> {
  return db
    .prepare(`SELECT ${COLUMNS} FROM sessions WHERE id = ? AND kind = 'session'`)
    .bind(id)
    .first<SessionRow>();
}

export function shareById(db: D1Database, id: string): Promise<SessionRow | null> {
  return db
    .prepare(`SELECT ${COLUMNS} FROM sessions WHERE id = ? AND kind = 'share'`)
    .bind(id)
    .first<SessionRow>();
}

// The session or share of `id`, when `owner` owns it.
export function hostOwnedBy(db: D1Database, id: string, owner: string): Promise<SessionRow | null> {
  return db
    .prepare(`SELECT ${COLUMNS} FROM sessions WHERE id = ? AND owner = ?`)
    .bind(id, owner)
    .first<SessionRow>();
}

// Ends every claim issued for the host of `id` so far, if `owner` owns it.
// Returns the host's kind and new epoch, or null when `owner` has no such host.
export function revokeHost(db: D1Database, id: string, owner: string) {
  return db
    .prepare(
      "UPDATE sessions SET epoch = epoch + 1 WHERE id = ? AND owner = ? RETURNING epoch, kind",
    )
    .bind(id, owner)
    .first<Pick<SessionRow, "epoch" | "kind">>();
}
