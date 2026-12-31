import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import type { Params } from "../commands/command.ts";
import { run } from "../commands/registry.ts";
import { snap } from "../capture/snap.ts";
import type { Manifest, Store } from "../capture/manifest.ts";
import { loadProject } from "../project/project.ts";
import { keepSettings, loadConfig } from "../project/settings.ts";
import { stateFolder } from "../project/state.ts";
import { installOf } from "../sandbox/install.ts";

// A command applied to the source before it is captured.
export type Step = { name: string; params: Params };

// What a runner does: the repository at a commit, with the steps applied,
// built and captured. The same job gives the same capture, so a runner on a
// laptop, in Docker or in a Cloudflare container is interchangeable. `root` is
// the folder of the repository the project lives in, and `config` its stored
// settings, for one that commits none.
export type Job = {
  repo: string;
  sha: string;
  steps?: Step[];
  root?: string;
  config?: unknown;
};

// A file the steps changed, as it reads after them.
export type Change = { path: string; content: string };

// `changed` is what a pull request must commit to reproduce the capture. The
// Docker runner copies a capture between stores and cannot say, so it omits it.
export type Done =
  | { ok: true; manifest: Manifest; changed?: Change[] }
  | { ok: false; reason: string };

export interface Runner {
  run(job: Job, store: Store): Promise<Done>;
}

// The longest a job may run before its runner kills it.
export const JOB_LIMIT_MS = 15 * 60 * 1000;

type Options = {
  // Where clones are made. Each job gets a fresh folder and removes it.
  work: string;

  // Installs the project's dependencies in a clone. Defaults to the project's
  // lockfile install.
  install?: (root: string) => Promise<void>;
};

async function exec(cwd: string, command: string[], env: Record<string, string> = {}) {
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    stdout: "ignore",
    stderr: "pipe",
  });
  const [error, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
  if (code !== 0) throw new Error(`${command.join(" ")} exited ${code}: ${error.trim()}`);
}

async function installFrom(root: string): Promise<void> {
  const { command, cwd } = await installOf(root, (await loadConfig(root)).install);
  // A package registry sometimes serves a truncated tarball; the second try gets a whole one.
  await exec(cwd, ["sh", "-c", command]).catch(() => exec(cwd, ["sh", "-c", command]));
}

// The files that differ from the checkout, new ones included and ignored ones
// not, read as text. A deleted file is left out: a proposal commits content.
export async function changesOf(dir: string): Promise<Change[]> {
  const listing = ["git", "ls-files", "--modified", "--others", "--exclude-standard", "-z"];
  const child = Bun.spawn(listing, { cwd: dir, stdout: "pipe" });
  const names = (await new Response(child.stdout).text()).split("\0").filter(Boolean).sort();
  const files = await Promise.all(
    names.map(async (name) => {
      const file = Bun.file(path.join(dir, name));

      return (await file.exists()) ? { path: name, content: await file.text() } : undefined;
    }),
  );

  return files.filter((file) => file !== undefined);
}

// Fixed, so that the same steps on the same commit make the same commit.
const AUTHOR = {
  GIT_AUTHOR_NAME: "lienzo",
  GIT_AUTHOR_EMAIL: "lienzo@localhost",
  GIT_AUTHOR_DATE: "2000-01-01T00:00:00Z",
  GIT_COMMITTER_NAME: "lienzo",
  GIT_COMMITTER_EMAIL: "lienzo@localhost",
  GIT_COMMITTER_DATE: "2000-01-01T00:00:00Z",
};

// The repository's address without the token it may carry. A path has none.
function withoutToken(repo: string): string {
  if (!URL.canParse(repo)) return repo;

  const url = new URL(repo);
  url.username = "";
  url.password = "";

  return url.href;
}

// A fresh checkout of the repository at the commit, under `work`. It holds that
// one commit and no history. The project's own code can read the folder, so
// git is never told to keep the token.
export async function cloneAt(work: string, repo: string, sha: string): Promise<string> {
  await mkdir(work, { recursive: true });
  const dir = await mkdtemp(path.join(work, "job-"));
  try {
    await exec(dir, ["git", "init", "-q"]);
    await exec(dir, ["git", "remote", "add", "origin", withoutToken(repo)]);
    await exec(dir, ["git", "fetch", "-q", "--depth=1", "--no-write-fetch-head", repo, sha]);
    await exec(dir, ["git", "checkout", "-q", "--detach", sha]);
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }

  return dir;
}

// Runs jobs on this machine, in a clone under `work`.
export function localRunner({ work, install = installFrom }: Options): Runner {
  return {
    async run(job, store) {
      const dir = await cloneAt(work, job.repo, job.sha);
      const root = path.resolve(dir, job.root ?? "");
      try {
        await keepSettings(root, job.config);
        const project = await loadProject(root);
        for (const step of job.steps ?? []) {
          const result = await run(project, step.name, step.params);
          if (!result.ok) return { ok: false, reason: `step ${step.name}: ${result.reason}` };
        }
        const changed = await changesOf(dir);
        if ((job.steps ?? []).length > 0) {
          await exec(dir, ["git", "commit", "-q", "-a", "--allow-empty", "-m", "steps"], AUTHOR);
        }

        await install(root);
        const snapped = await snap(project, store);

        return snapped.ok ? { ...snapped, changed } : snapped;
      } finally {
        await rm(dir, { recursive: true, force: true });
        await rm(stateFolder(root), { recursive: true, force: true });
      }
    },
  };
}
