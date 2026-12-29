const encoder = new TextEncoder();

function base64url(bytes: ArrayBuffer | Uint8Array | string): string {
  const raw = typeof bytes === "string" ? encoder.encode(bytes) : new Uint8Array(bytes);
  let binary = "";
  for (const byte of raw) binary += String.fromCharCode(byte);

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

// The App's own credential, valid ten minutes. `pem` is a PKCS#8 key: Web
// Crypto imports no other form.
export async function appJwt(id: string, pem: string, now = Date.now()): Promise<string> {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const seconds = Math.floor(now / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({ iat: seconds - 60, exp: seconds + 9 * 60, iss: id }),
  )}`;
  const signature = await crypto.subtle.sign(key.algorithm, key, encoder.encode(unsigned));

  return `${unsigned}.${base64url(signature)}`;
}

// The GitHub App that reads private repositories. Both are Worker secrets;
// without them only public repositories are cloned.
export type AppEnv = { GITHUB_APP_ID?: string; GITHUB_APP_KEY?: string };

export type Credentials = { id: string; key: string };

export const credentialsOf = (env: AppEnv): Credentials | undefined =>
  env.GITHUB_APP_ID && env.GITHUB_APP_KEY
    ? { id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }
    : undefined;

// `owner/name`.
export const REPO = /^[\w.-]+\/[\w.-]+$/;

type Call = { method?: string; body?: string; accept?: string };

// Every call to GitHub's API. `authorization` is the whole header, since one
// endpoint takes the App's client secret and the rest take a token.
export function github(
  path: string,
  authorization: string,
  { method, body, accept = "application/vnd.github+json" }: Call = {},
): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    method,
    body,
    headers: {
      authorization,
      accept,
      "user-agent": "lienzo-edge",
      "x-github-api-version": "2022-11-28",
    },
  });
}

export const api = (path: string, token: string, call?: Call) =>
  github(path, `Bearer ${token}`, call);

// The data of a GraphQL query, or undefined when GitHub answers none.
export async function graphql<T>(
  token: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<T | undefined> {
  const answer = await api("/graphql", token, {
    method: "POST",
    body: JSON.stringify({ query, variables }),
  });
  if (!answer.ok) return undefined;

  return ((await answer.json()) as { data?: T }).data;
}

// A token that reads `owner/name` and nothing else, for the hour at most.
// Undefined when the App is not installed there, so a public repository is
// cloned without one.
export async function readToken(
  credentials: Credentials,
  repo: string,
): Promise<string | undefined> {
  return installationToken(credentials, repo, { contents: "read" });
}

export async function installationToken(
  { id, key }: Credentials,
  repo: string,
  permissions: Record<string, string>,
): Promise<string | undefined> {
  const jwt = await appJwt(id, key);
  const installation = await api(`/repos/${repo}/installation`, jwt);
  if (installation.status === 404) return undefined;
  if (!installation.ok) throw new Error(`GitHub answered ${installation.status} for ${repo}`);

  const { id: installationId } = (await installation.json()) as { id: number };
  const minted = await api(`/app/installations/${installationId}/access_tokens`, jwt, {
    method: "POST",
    body: JSON.stringify({
      repositories: [repo.split("/")[1]],
      permissions,
    }),
  });
  if (!minted.ok) throw new Error(`GitHub refused a token for ${repo}: ${minted.status}`);

  return ((await minted.json()) as { token: string }).token;
}

export type Proposal = {
  base: string;
  branch: string;
  title: string;
  body: string;
  files: { path: string; content: string }[];
};

// A branch off `base` holding `files`, and a pull request from it, all made by
// the App so the cloud is the author. Returns the pull request's URL, or
// undefined when the App is not installed.
export async function openPullRequest(
  credentials: Credentials,
  repo: string,
  { base, branch, title, body, files }: Proposal,
): Promise<string | undefined> {
  const token = await installationToken(credentials, repo, {
    contents: "write",
    pull_requests: "write",
  });
  if (token === undefined) return undefined;

  const call = async (path: string, init?: Call) => {
    const response = await api(`/repos/${repo}${path}`, token, init);
    if (!response.ok && !(init === undefined && response.status === 404)) {
      throw new Error(`GitHub refused ${init?.method ?? "GET"} ${path}: ${response.status}`);
    }

    return response;
  };

  const { object } = (await (await call(`/git/ref/heads/${base}`)).json()) as {
    object: { sha: string };
  };
  await call("/git/refs", {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: object.sha }),
  });

  for (const { path, content } of files) {
    const existing = await call(`/contents/${path}?ref=${encodeURIComponent(branch)}`);
    const sha = existing.ok ? ((await existing.json()) as { sha: string }).sha : undefined;
    await call(`/contents/${path}`, {
      method: "PUT",
      body: JSON.stringify({
        message: title,
        branch,
        sha,
        content: btoa(String.fromCharCode(...encoder.encode(content))),
      }),
    });
  }

  const made = await call("/pulls", {
    method: "POST",
    body: JSON.stringify({ title, body, head: branch, base }),
  });

  return ((await made.json()) as { html_url: string }).html_url;
}

export type Check = { title: string; summary: string; url: string };

// A completed check run on `sha`, so the commit and its pull request link to
// the review of what it changed. Returns false when the App is not installed.
export async function checkRun(
  credentials: Credentials,
  repo: string,
  sha: string,
  { title, summary, url }: Check,
): Promise<boolean> {
  const token = await installationToken(credentials, repo, { checks: "write" });
  if (token === undefined) return false;

  const made = await api(`/repos/${repo}/check-runs`, token, {
    method: "POST",
    body: JSON.stringify({
      name: "lienzo",
      head_sha: sha,
      status: "completed",
      conclusion: "neutral",
      details_url: url,
      output: { title, summary },
    }),
  });
  if (!made.ok) throw new Error(`GitHub refused a check run for ${repo}@${sha}: ${made.status}`);

  return true;
}
