import { CONTROL } from "./control.ts";
import { readToken } from "./github.ts";
import { randomHex } from "./db.ts";

export type SessionEnv = {
  SESSIONS: DurableObjectNamespace;
  GITHUB_APP_ID?: string;
  GITHUB_APP_KEY?: string;
};

export type Started =
  | { ok: true; id: string; url: string; canvas: string }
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

// A session's id is its capability: 128 random bits in its hostname, which
// only the person it was given to can open. `root` and `config` open a
// project's folder with its stored config.
export async function startSession(
  env: SessionEnv,
  host: string,
  repo: string,
  sha: string,
  project: { root?: string; config?: unknown } = {},
): Promise<Started> {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) {
    return { ok: false, status: 501, reason: "no GitHub App" };
  }

  const id = randomHex(16);
  const token = await readToken({ id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }, repo);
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

  const domain = host.split(".").slice(1).join(".");

  return { ok: true, id, canvas: result.canvas, url: `https://s-${id}.${domain}${result.canvas}` };
}
