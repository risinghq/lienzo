// The GitHub calls the cloud makes, as the GitHub App acting for a user.
// docs.github.com, "Generating a user access token for a GitHub App": the
// token is a `ghu_` token that expires after 8 hours.

export type User = { id: number; login: string; name: string };
export type Token = { value: string; expires: number };
export type Repo = { name: string; defaultBranch: string };

export type GitHub = {
  authorizeUrl(state: string, challenge: string): string;
  exchange(code: string, verifier: string): Promise<Token>;
  user(token: string): Promise<User>;
  // The repositories the app is installed on that the user can push to.
  repos(token: string): Promise<Repo[]>;
  hasBranch(token: string, repo: string, branch: string): Promise<boolean>;
  // A file's text at the branch, or undefined when the branch lacks it.
  file(token: string, repo: string, branch: string, path: string): Promise<string | undefined>;
};

const API = "https://api.github.com";
const HOURS_8 = 8 * 60 * 60;

type App = { clientId: string; clientSecret: string; callback: string };

async function call(
  token: string,
  url: string,
  accept = "application/vnd.github+json",
): Promise<Response> {
  return fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept,
      "x-github-api-version": "2022-11-28",
    },
  });
}

async function json<T>(token: string, url: string): Promise<T> {
  const answer = await call(token, url);
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${new URL(url).pathname}`);

  return (await answer.json()) as T;
}

// Every page of a list, following the `Link` header's next page.
async function pages<T>(token: string, url: string, field: string): Promise<T[]> {
  const all: T[] = [];
  for (let next: string | undefined = url; next;) {
    const answer = await call(token, next);
    if (!answer.ok)
      throw new Error(`GitHub answered ${answer.status} to ${new URL(next).pathname}`);
    all.push(...((await answer.json()) as Record<string, T[]>)[field]!);
    next = /<([^>]+)>;\s*rel="next"/.exec(answer.headers.get("link") ?? "")?.[1];
  }

  return all;
}

type Installation = { id: number };
type ListedRepo = { full_name: string; default_branch: string; permissions?: { push?: boolean } };

export function github(app: App): GitHub {
  return {
    authorizeUrl(state, challenge) {
      const url = new URL("https://github.com/login/oauth/authorize");
      url.search = new URLSearchParams({
        client_id: app.clientId,
        redirect_uri: app.callback,
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }).toString();

      return url.href;
    },

    async exchange(code, verifier) {
      const answer = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({
          client_id: app.clientId,
          client_secret: app.clientSecret,
          code,
          code_verifier: verifier,
          redirect_uri: app.callback,
        }),
      });
      const body = (await answer.json()) as Record<string, unknown>;
      if (typeof body.access_token !== "string") {
        throw new Error(
          `GitHub refused the login: ${String(body.error_description ?? body.error)}`,
        );
      }
      // An app that does not expire user tokens gives no `expires_in`.
      const seconds = typeof body.expires_in === "number" ? body.expires_in : HOURS_8;

      return { value: body.access_token, expires: Date.now() + seconds * 1000 };
    },

    async user(token) {
      const user = await json<{ id: number; login: string; name: string | null }>(
        token,
        `${API}/user`,
      );

      return { id: user.id, login: user.login, name: user.name ?? user.login };
    },

    async repos(token) {
      const installs = await pages<Installation>(
        token,
        `${API}/user/installations?per_page=100`,
        "installations",
      );
      const lists = await Promise.all(
        installs.map((install) =>
          pages<ListedRepo>(
            token,
            `${API}/user/installations/${install.id}/repositories?per_page=100`,
            "repositories",
          ),
        ),
      );

      return lists
        .flat()
        .filter((repo) => repo.permissions?.push)
        .map((repo) => ({ name: repo.full_name, defaultBranch: repo.default_branch }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async hasBranch(token, repo, branch) {
      const answer = await call(
        token,
        `${API}/repos/${repo}/branches/${encodeURIComponent(branch)}`,
      );

      return answer.ok;
    },

    async file(token, repo, branch, path) {
      const url = new URL(`${API}/repos/${repo}/contents/${path}`);
      url.searchParams.set("ref", branch);
      const answer = await call(token, url.href, "application/vnd.github.raw+json");
      if (answer.status === 404) return undefined;
      if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${url.pathname}`);

      return answer.text();
    },
  };
}
