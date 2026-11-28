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
  config: unknown;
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
