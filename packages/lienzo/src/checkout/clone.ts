import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { exec } from "./exec.ts";

// What to check out: a commit of a repository, and the token that reads a
// private one.
export type Wanted = { repo: string; sha: string; token?: string };

// A fresh checkout of the commit, under `work`. It holds that one commit and no
// history. The project's own code can read the folder, so git is never told to
// keep the token.
export async function clone(work: string, { repo, sha, token }: Wanted): Promise<string> {
  await mkdir(work, { recursive: true });
  const dir = await mkdtemp(path.join(work, "job-"));
  const from = token ? repo.replace("https://", `https://x-access-token:${token}@`) : repo;

  try {
    await exec(dir, ["git", "init", "-q"]);
    await exec(dir, ["git", "remote", "add", "origin", repo]);
    await exec(dir, ["git", "fetch", "-q", "--depth=1", "--no-write-fetch-head", from, sha]);
    await exec(dir, ["git", "checkout", "-q", "--detach", sha]);
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    const reason = error instanceof Error ? error.message : String(error);

    // Git echoes the address it was given, and the reason is shown to people.
    throw new Error(token ? reason.replaceAll(token, "***") : reason);
  }

  return dir;
}
