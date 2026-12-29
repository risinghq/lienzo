import { api } from "./github.ts";

const PAGE = 100;

async function ask<T>(path: string, token: string): Promise<T | undefined> {
  const response = await api(path, token);

  return response.ok ? ((await response.json()) as T) : undefined;
}

// The repositories `token`'s owner can reach through an installation of the
// App, as `owner/name`, first page of each installation. GitHub filters by the
// user's own access, so a repository the person cannot read never appears.
export async function reachableRepos(token: string): Promise<string[]> {
  const installed = await ask<{ installations: { id: number }[] }>(
    `/user/installations?per_page=${PAGE}`,
    token,
  );
  const lists = await Promise.all(
    (installed?.installations ?? []).map((installation) =>
      ask<{ repositories: { full_name: string }[] }>(
        `/user/installations/${installation.id}/repositories?per_page=${PAGE}`,
        token,
      ),
    ),
  );

  return [
    ...new Set(lists.flatMap((list) => list?.repositories.map((repo) => repo.full_name) ?? [])),
  ].sort();
}
