import type { Config } from "@risinghq/lienzo/config";
import type { Lived } from "./session-state.ts";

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

  // What its sessions may reach besides the package registries (network.ts).
  hosts: string[];
};

export type NewProject = Omit<Project, "id" | "hosts">;

type Row = Omit<Project, "config" | "hosts"> & { config: string; hosts: string };

const projectOf = (row: Row): Project => ({
  ...row,
  config: JSON.parse(row.config),
  hosts: JSON.parse(row.hosts),
});

// A GitHub account. A member may use what the service pays for (members.ts).
export type Person = { login: string; id: number; isMember: boolean };

export async function signUp(db: D1Database, { login, id, isMember }: Person, now: number) {
  await db
    .prepare(
      "INSERT INTO users (login, github_id, member, created) VALUES (?, ?, ?, ?) ON CONFLICT (login) DO UPDATE SET github_id = excluded.github_id, member = excluded.member",
    )
    .bind(login, id, isMember ? 1 : 0, now)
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
  project: NewProject,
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

// The project of the owner's repo and folder, new or as it stands: adding a
// repository again must not lose the settings it was given.
export async function addProject(
  db: D1Database,
  project: NewProject,
  now: number,
): Promise<string> {
  const { owner, repo, root, config } = project;
  const found = await db
    .prepare(
      "INSERT INTO projects (id, owner, repo, root, config, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (owner, repo, root) DO UPDATE SET repo = excluded.repo RETURNING id",
    )
    .bind(crypto.randomUUID(), owner, repo, root, JSON.stringify(config), now)
    .first<{ id: string }>();

  return found!.id;
}

export type Commands = Pick<Config, "dev" | "install">;

// Changes the two commands and leaves the frames, which a running session may
// be saving.
export async function saveCommands(db: D1Database, id: string, { dev, install }: Commands) {
  const changed =
    install === undefined
      ? "json_remove(json_set(config, '$.dev', ?2), '$.install')"
      : "json_set(config, '$.dev', ?2, '$.install', ?3)";
  const values = install === undefined ? [id, dev] : [id, dev, install];

  await db
    .prepare(`UPDATE projects SET config = ${changed} WHERE id = ?1`)
    .bind(...values)
    .run();
}

export async function saveNetwork(db: D1Database, id: string, hosts: string[]) {
  await db
    .prepare("UPDATE projects SET hosts = ? WHERE id = ?")
    .bind(JSON.stringify(hosts), id)
    .run();
}

// The hosts the owner of the session's project approved. A session of no project
// has none.
export async function networkOf(db: D1Database, session: string): Promise<string[]> {
  const found = await db
    .prepare("SELECT hosts FROM projects WHERE id = (SELECT project FROM sessions WHERE id = ?)")
    .bind(session)
    .first<{ hosts: string }>();

  return found ? JSON.parse(found.hosts) : [];
}

// Keeps the frames a session drew in the project it was opened from, when they
// are not the ones the project holds.
export async function saveFrames(db: D1Database, session: string, frames: Config["frames"]) {
  await db
    .prepare(
      `UPDATE projects SET config = json_set(config, '$.frames', json(?1))
       WHERE id = (SELECT project FROM sessions WHERE id = ?2)
         AND json_extract(config, '$.frames') IS NOT json(?1)`,
    )
    .bind(JSON.stringify(frames), session)
    .run();
}

export async function removeProject(db: D1Database, id: string) {
  await db.prepare("DELETE FROM projects WHERE id = ?").bind(id).run();
}

export type Listed = Pick<Project, "id" | "repo" | "root"> & { opened: number | null };

// The owner's projects, the one opened last first.
export async function recentProjects(db: D1Database, owner: string): Promise<Listed[]> {
  const { results } = await db
    .prepare(
      `SELECT id, repo, root, (SELECT max(created) FROM sessions WHERE project = projects.id) AS opened
       FROM projects WHERE owner = ? ORDER BY coalesce(opened, created) DESC`,
    )
    .bind(owner)
    .all<Listed>();

  return results;
}

export async function projectsOf(db: D1Database, owner: string): Promise<Project[]> {
  const { results } = await db
    .prepare(
      "SELECT id, owner, repo, root, config, hosts FROM projects WHERE owner = ? ORDER BY created",
    )
    .bind(owner)
    .all<Row>();

  return results.map(projectOf);
}

export async function findProject(db: D1Database, id: string): Promise<Project | undefined> {
  const row = await db
    .prepare("SELECT id, owner, repo, root, config, hosts FROM projects WHERE id = ?")
    .bind(id)
    .first<Row>();

  return row ? projectOf(row) : undefined;
}

// A `session` runs in a container; a `share` is a developer's own dev server,
// reached through the relay.
export type Kind = "session" | "share";

// What a session and a share have in common: an address and who owns it.
export type HostRow = {
  label: string;
  id: string;
  owner: string | null;
  kind: Kind;
  epoch: number;
};

// hours.ts writes what a session did, and session-state.ts reads it.
export type SessionRow = HostRow &
  Lived & {
    base: string | null;

    // What a page opened: the project and the commit. The API names neither.
    project: string | null;
    sha: string | null;
  };

const HOST_COLUMNS = "label, id, owner, kind, epoch";
const SESSION_COLUMNS = `${HOST_COLUMNS}, canvas, base, project, sha, failure, seen, ended`;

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

export function hostByLabel(db: D1Database, label: string): Promise<HostRow | null> {
  return db
    .prepare(`SELECT ${HOST_COLUMNS} FROM sessions WHERE label = ?`)
    .bind(label)
    .first<HostRow>();
}

// The container session of `id`; a share is not one, so a page that asks a
// container never starts one for a share's id.
export function sessionById(db: D1Database, id: string): Promise<SessionRow | null> {
  return db
    .prepare(`SELECT ${SESSION_COLUMNS} FROM sessions WHERE id = ? AND kind = 'session'`)
    .bind(id)
    .first<SessionRow>();
}

export function shareById(db: D1Database, id: string): Promise<HostRow | null> {
  return db
    .prepare(`SELECT ${HOST_COLUMNS} FROM sessions WHERE id = ? AND kind = 'share'`)
    .bind(id)
    .first<HostRow>();
}

// The session or share of `id`, when `owner` owns it.
export function hostOwnedBy(db: D1Database, id: string, owner: string): Promise<HostRow | null> {
  return db
    .prepare(`SELECT ${HOST_COLUMNS} FROM sessions WHERE id = ? AND owner = ?`)
    .bind(id, owner)
    .first<HostRow>();
}

// Ends every claim issued for the host of `id` so far, if `owner` owns it.
// Returns the host's kind and new epoch, or null when `owner` has no such host.
export function revokeHost(db: D1Database, id: string, owner: string) {
  return db
    .prepare(
      "UPDATE sessions SET epoch = epoch + 1 WHERE id = ? AND owner = ? RETURNING epoch, kind",
    )
    .bind(id, owner)
    .first<Pick<HostRow, "epoch" | "kind">>();
}
