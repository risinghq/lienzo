import type { Change } from "@risinghq/lienzo/checkout/change";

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
  files: Change[];

  // The commit `files` were changed at. Without it they are taken to differ from
  // the newest commit of `base`.
  sha?: string;
};

type Post = (path: string, body: object) => Promise<unknown>;

// What a tree takes for one file: its text, the bytes GitHub stored for it, or
// null to delete it.
async function entryOf(post: Post, { path, content, encoding, isExecutable }: Change) {
  const entry = { path, mode: isExecutable ? "100755" : "100644", type: "blob" };
  if (content === null) return { ...entry, sha: null };
  if (encoding === undefined) return { ...entry, content };

  const { sha } = (await post("/git/blobs", { content, encoding })) as { sha: string };

  return { ...entry, sha };
}

// One commit on `branch` holding `files`, and a pull request from it to `base`,
// all made by the App so the cloud is the author. The files are whole, so the
// commit goes on the one they were changed at: on a later one it would undo what
// was merged meanwhile. The branch is made last, so a file GitHub refuses leaves
// none behind. Returns the pull request's URL, or undefined when the App is not
// installed.
export async function openPullRequest(
  credentials: Credentials,
  repo: string,
  { base, branch, title, body, files, sha }: Proposal,
): Promise<string | undefined> {
  const token = await installationToken(credentials, repo, {
    contents: "write",
    pull_requests: "write",
  });
  if (token === undefined) return undefined;

  const call = async (path: string, init?: Call): Promise<unknown> => {
    const response = await api(`/repos/${repo}${path}`, token, init);
    if (!response.ok) {
      throw new Error(`GitHub refused ${init?.method ?? "GET"} ${path}: ${response.status}`);
    }

    return response.json();
  };
  const post: Post = (path, value) => call(path, { method: "POST", body: JSON.stringify(value) });

  const from = (await call(`/commits/${sha ?? encodeURIComponent(`heads/${base}`)}`)) as {
    sha: string;
    commit: { tree: { sha: string } };
  };
  const tree = (await post("/git/trees", {
    base_tree: from.commit.tree.sha,
    tree: await Promise.all(files.map((file) => entryOf(post, file))),
  })) as { sha: string };
  const commit = (await post("/git/commits", {
    message: title,
    tree: tree.sha,
    parents: [from.sha],
  })) as { sha: string };
  await post("/git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });

  const made = (await post("/pulls", { title, body, head: branch, base })) as { html_url: string };

  return made.html_url;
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
