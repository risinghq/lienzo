// The git calls lienzo makes, run in the project's root. A project in a
// monorepo is a folder of the repository, so paths stay relative to the root.
import { spawnIn, type Run } from "./spawn.ts";

type Made = { ok: true; commit: string } | { ok: false; reason: string };
type Done = { ok: true } | { ok: false; reason: string };

function git(root: string, args: string[]): Promise<Run> {
  return spawnIn(root, ["git", ...args]);
}

function done(run: Run, failed: string): Done {
  return run.ok ? { ok: true } : { ok: false, reason: run.err || failed };
}

// Whether the root is in a repository that has a commit to compare with.
export async function hasHead(root: string): Promise<boolean> {
  return (await git(root, ["rev-parse", "--verify", "--quiet", "HEAD"])).ok;
}

// The file's text in the last commit, or undefined when it has none there.
export async function headText(root: string, file: string): Promise<string | undefined> {
  const shown = await git(root, ["show", `HEAD:./${file}`]);

  return shown.ok ? shown.out : undefined;
}

// The file's changes since the last commit, as `git diff` writes them.
export async function diffOf(root: string, file: string): Promise<string> {
  return (await git(root, ["diff", "--no-color", "--no-ext-diff", "HEAD", "--", file])).out;
}

// Commits the files as they stand, and only them, whatever else is staged.
// Returns the new commit's hash, or the reason git gave.
export async function commitFiles(root: string, files: string[], message: string): Promise<Made> {
  const made = await git(root, ["commit", "--only", "--quiet", "-m", message, "--", ...files]);
  if (!made.ok) return { ok: false, reason: made.err || "git commit failed" };

  const head = await git(root, ["rev-parse", "--short", "HEAD"]);

  return { ok: true, commit: head.out.trim() };
}

// The checked-out branch, or undefined when HEAD is detached.
export async function currentBranch(root: string): Promise<string | undefined> {
  const named = await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]);

  return named.ok ? named.out.trim() : undefined;
}

export async function hasBranch(root: string, name: string): Promise<boolean> {
  return (await git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${name}`])).ok;
}

export async function hasRemote(root: string, name: string): Promise<boolean> {
  return (await git(root, ["remote", "get-url", name])).ok;
}

// Starts a branch at HEAD and checks it out. The working tree stays as it is.
export async function startBranch(root: string, name: string): Promise<Done> {
  return done(await git(root, ["switch", "--quiet", "-c", name]), "git switch failed");
}

export async function pushBranch(root: string, remote: string, name: string): Promise<Done> {
  const pushed = await git(root, ["push", "--quiet", "--set-upstream", remote, name]);

  return done(pushed, "git push failed");
}
