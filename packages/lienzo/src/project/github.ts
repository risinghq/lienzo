// The GitHub calls lienzo makes, through the GitHub CLI in the project's root.
// gh acts as the person logged in to it, so a pull request is theirs.
import { spawnIn, type Run } from "./spawn.ts";

type Found = { ok: true; value: string } | { ok: false; reason: string };

export type Pull = { base: string; head: string; title: string; body: string };

async function gh(root: string, args: string[], failed: string): Promise<Found> {
  const run: Run = await spawnIn(root, ["gh", ...args]);
  if (!run.ok) return { ok: false, reason: run.err || failed };

  return { ok: true, value: run.out.trim() };
}

// The repository's default branch on GitHub. lienzo asks before it commits or
// pushes, so gh missing or logged out stops it with nothing done.
export function defaultBranch(root: string): Promise<Found> {
  const view = ["repo", "view", "--json", "defaultBranchRef", "--jq", ".defaultBranchRef.name"];

  return gh(root, view, "gh repo view failed");
}

// The URL of the open pull request from the branch, or "" when there is none.
export function openPull(root: string, branch: string): Promise<Found> {
  const list = ["pr", "list", "--head", branch, "--state", "open", "--json", "url"];

  return gh(root, [...list, "--jq", ".[0].url // empty"], "gh pr list failed");
}

// Opens a pull request and returns its URL, the last line gh prints.
export async function createPull(root: string, pull: Pull): Promise<Found> {
  const create = ["pr", "create", "--base", pull.base, "--head", pull.head];
  const made = await gh(
    root,
    [...create, "--title", pull.title, "--body", pull.body],
    "gh pr create failed",
  );
  if (!made.ok) return made;

  return { ok: true, value: made.value.split("\n").at(-1)! };
}
