import { CONTROL } from "./control.ts";
import { readToken } from "./github.ts";
import { randomHex, recordSession } from "./db.ts";

export type SessionEnv = {
  DB: D1Database;
  SESSIONS: DurableObjectNamespace;
  GITHUB_APP_ID?: string;
  GITHUB_APP_KEY?: string;
};

export type Started =
  | { ok: true; id: string; label: string; url: string; canvas: string }
  | { ok: false; status: number; reason: string };

// Calls the control server of a session's container.
export function askSession(
  env: SessionEnv,
  id: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const container = env.SESSIONS.get(env.SESSIONS.idFromName(id));

  return container.fetch(
    new Request(`http://session${CONTROL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

// Starts a container for `repo` at `sha` and gives it a readable host,
// `<repo name>-<4 characters>`. The host is no secret: the edge opens it only
// for `owner` (see hosts.ts). `root` and `config` open a project's folder with
// its stored config. `withToken` false clones the repo without the App's read
// token, so a public repo is all the session can reach.
export async function startSession(
  env: SessionEnv,
  host: string,
  repo: string,
  sha: string,
  owner: string | undefined,
  project: { root?: string; config?: unknown } = {},
  withToken = true,
): Promise<Started> {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) {
    return { ok: false, status: 501, reason: "no GitHub App" };
  }

  const id = randomHex(16);
  const token = withToken
    ? await readToken({ id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }, repo)
    : undefined;
  const started = await askSession(env, id, "/start", {
    repo: `https://github.com/${repo}`,
    sha,
    token,
    ...project,
  });
  const result = (await started.json().catch(() => undefined)) as
    | { ok: true; canvas: string }
    | { ok: false; reason: string }
    | undefined;
  if (!result?.ok) {
    return {
      ok: false,
      status: 422,
      reason: result?.reason ?? `the session answered ${started.status}`,
    };
  }

  const label = await recordSession(env.DB, repo.split("/")[1]!, id, owner, Date.now());
  const domain = host.split(".").slice(1).join(".");

  return {
    ok: true,
    id,
    label,
    canvas: result.canvas,
    url: `https://${label}.${domain}${result.canvas}`,
  };
}
