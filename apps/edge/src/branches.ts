import { api, graphql, installationToken, type Credentials } from "./github.ts";

// The most GitHub lists in one answer. A repository with more is searched.
const MOST = 100;

export type Branch = {
  name: string;
  subject: string;
  committed: string;
  author: string | undefined;
  pull: { number: number; title: string } | undefined;
};

export type Branches = {
  // The default branch, first in the project's page. Undefined in an empty repository.
  main: Branch | undefined;

  // The other branches, the one committed to last first.
  others: Branch[];

  // How many branches match, which may be more than are listed.
  total: number;
};

type Ref = {
  name: string;
  target: {
    messageHeadline: string;
    committedDate: string;
    author: { user: { login: string } | null; name: string | null } | null;
  };
  associatedPullRequests: { nodes: { number: number; title: string }[] };
};

type Answer = {
  repository: {
    defaultBranchRef: Ref | null;
    refs: { totalCount: number; nodes: Ref[] } | null;
  } | null;
};

const QUERY = `
fragment branch on Ref {
  name
  target { ... on Commit { messageHeadline committedDate author { name user { login } } } }
  associatedPullRequests(states: OPEN, first: 1) { nodes { number title } }
}

query Branches($owner: String!, $name: String!, $search: String, $most: Int!) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { ...branch }
    refs(refPrefix: "refs/heads/", first: $most, query: $search) {
      totalCount
      nodes { ...branch }
    }
  }
}`;

const branchOf = ({ name, target, associatedPullRequests }: Ref): Branch => ({
  name,
  subject: target.messageHeadline,
  committed: target.committedDate,
  author: target.author?.user?.login ?? target.author?.name ?? undefined,
  pull: associatedPullRequests.nodes[0],
});

// The branches of `repo` whose name holds `search`, or undefined when the App
// cannot read them.
export async function branchesOf(
  credentials: Credentials,
  repo: string,
  search: string,
): Promise<Branches | undefined> {
  const token = await installationToken(credentials, repo, {
    contents: "read",
    pull_requests: "read",
  });
  if (!token) return undefined;

  const [owner, name] = repo.split("/");
  const answer = await graphql<Answer>(token, QUERY, { owner, name, search, most: MOST });
  if (!answer?.repository) return undefined;

  const { defaultBranchRef, refs } = answer.repository;
  const others = (refs?.nodes ?? [])
    .filter((ref) => ref.name !== defaultBranchRef?.name)
    .map(branchOf)
    .sort((a, b) => b.committed.localeCompare(a.committed));

  return {
    main: defaultBranchRef ? branchOf(defaultBranchRef) : undefined,
    others,
    total: refs?.totalCount ?? 0,
  };
}

// The commit `branch` points at now, or undefined when `repo` has no such
// branch. A form names the branch, so the name is not trusted.
export async function headOf(
  token: string,
  repo: string,
  branch: string,
): Promise<string | undefined> {
  const segments = branch.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    return undefined;
  }

  const answer = await api(
    `/repos/${repo}/git/ref/heads/${segments.map(encodeURIComponent).join("/")}`,
    token,
  );
  if (!answer.ok) return undefined;

  return ((await answer.json()) as { object: { sha: string } }).object.sha;
}
