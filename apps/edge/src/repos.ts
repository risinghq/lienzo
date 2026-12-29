import { api } from "./github.ts";

const PAGE = 100;

// A thousand repositories of one installation, the ones the list can hold.
const MOST_PAGES = 10;

export type Repo = { name: string; isPrivate: boolean; pushed: string | null };

type Listed = {
  total_count: number;
  repositories: { full_name: string; private: boolean; pushed_at: string | null }[];
};

async function ask<T>(path: string, token: string): Promise<T | undefined> {
  const response = await api(path, token);

  return response.ok ? ((await response.json()) as T) : undefined;
}

async function installedOn(installation: number, token: string): Promise<Repo[]> {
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

  return [first, ...rest].flatMap((list) =>
    (list?.repositories ?? []).map((repo) => ({
      name: repo.full_name,
      isPrivate: repo.private,
      pushed: repo.pushed_at,
    })),
  );
}

// The repositories `token`'s owner can reach through an installation of the
// App, the one pushed to last first. GitHub filters by the user's own access,
// so a repository the person cannot read never appears.
export async function reachableRepos(token: string): Promise<Repo[]> {
  const installed = await ask<{ installations: { id: number }[] }>(
    `/user/installations?per_page=${PAGE}`,
    token,
  );
  const lists = await Promise.all(
    (installed?.installations ?? []).map(({ id }) => installedOn(id, token)),
  );
  const byName = new Map(lists.flat().map((repo) => [repo.name, repo]));

  return [...byName.values()].sort((a, b) => (b.pushed ?? "").localeCompare(a.pushed ?? ""));
}
