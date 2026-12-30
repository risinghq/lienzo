import { api } from "./github.ts";

// The App on GitHub. Its slug is part of each address a person installs it at.
const SLUG = "lienzo-rising";
const APP_URL = `https://github.com/apps/${SLUG}/installations/new`;

// The organization the App belongs to, and where its owners make it public.
export const APP_OWNER = "risinghq";
export const VISIBILITY_URL = `https://github.com/organizations/${APP_OWNER}/settings/apps/${SLUG}/advanced`;

const PAGE = 100;

// A thousand repositories of one installation, the ones the list can hold.
const MOST_PAGES = 10;

export type Installation = {
  id: number;
  account: { login: string };

  // Where its owner chooses which repositories the App reads.
  html_url: string;
  repository_selection: "all" | "selected";
};

export type Repo = { name: string; isPrivate: boolean; pushed: string | null };

type Listed = {
  total_count: number;
  repositories: { full_name: string; private: boolean; pushed_at: string | null }[];
};

// Where a person installs the App: on the account of `target`, or on one they
// choose there.
export const installUrl = (target?: number) =>
  target === undefined ? APP_URL : `${APP_URL}/permissions?target_id=${target}`;

// Whether an account other than the owner can install the App. GitHub answers 404
// at the installation address of a private one, and to anyone who asks for the
// App without a login. Any other failure says nothing of the App.
export async function isAppPublic(): Promise<boolean> {
  const answer = await fetch(`https://api.github.com/apps/${SLUG}`, {
    headers: { "user-agent": "lienzo-edge" },
    // GitHub allows few calls without a login.
    cf: { cacheTtlByStatus: { "200-299": 3600, "404": 60 }, cacheEverything: true },
  });

  return answer.status !== 404;
}

async function ask<T>(path: string, token: string): Promise<T | undefined> {
  const response = await api(path, token);

  return response.ok ? ((await response.json()) as T) : undefined;
}

// The installations of the App that the owner of `token` has access to.
// Undefined when GitHub refuses the token.
export async function installationsOf(token: string): Promise<Installation[] | undefined> {
  const answer = await ask<{ installations: Installation[] }>(
    `/user/installations?per_page=${PAGE}`,
    token,
  );

  return answer?.installations;
}

// The repositories of an installation that the owner of `token` can reach, the
// one pushed to last first. GitHub filters by the person's own access, so a
// repository they cannot read never appears.
export async function reposOf(installation: number, token: string): Promise<Repo[]> {
  const read = (page: number) =>
    ask<Listed>(
      `/user/installations/${installation}/repositories?per_page=${PAGE}&page=${page}`,
      token,
    );

  const first = await read(1);
  const pages = Math.min(Math.ceil((first?.total_count ?? 0) / PAGE), MOST_PAGES);
  const rest = await Promise.all(
    Array.from({ length: Math.max(pages - 1, 0) }, (_, index) => read(index + 2)),
  );

  return [first, ...rest]
    .flatMap((list) => list?.repositories ?? [])
    .map((repo) => ({ name: repo.full_name, isPrivate: repo.private, pushed: repo.pushed_at }))
    .sort((a, b) => (b.pushed ?? "").localeCompare(a.pushed ?? ""));
}
