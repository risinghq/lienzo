import { rm } from "node:fs/promises";
import path from "node:path";
import type { Params } from "../commands/command.ts";
import { run } from "../commands/registry.ts";
import { snap } from "../capture/snap.ts";
import type { Manifest, Store } from "../capture/manifest.ts";
import type { Change } from "../checkout/change.ts";
import { changesOf } from "../checkout/changes.ts";
import { clone } from "../checkout/clone.ts";
import { exec } from "../checkout/exec.ts";
import { install } from "../checkout/install.ts";
import { loadProject } from "../project/project.ts";
import { keepSettings, loadConfig } from "../project/settings.ts";
import { stateFolder } from "../project/state.ts";

// A command applied to the source before it is captured.
export type Step = { name: string; params: Params };

// What a runner does: the repository at a commit, with the steps applied,
// built and captured. The same job gives the same capture, so a runner on a
// laptop or in a Cloudflare container is interchangeable. `token` reads a
// private repository. `root` is the folder of the repository the project lives
// in, and `config` its stored settings, for one that commits none.
export type Job = {
  repo: string;
  sha: string;
  token?: string;
  steps?: Step[];
  root?: string;
  config?: unknown;
};

// `changed` is what a pull request must commit to reproduce the capture.
export type Done =
  | { ok: true; manifest: Manifest; changed: Change[] }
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
  // configured install, or its lockfile's.
  install?: (root: string) => Promise<void>;
};

const installFrom = async (root: string) => install(root, (await loadConfig(root)).install);

// Fixed, so that the same steps on the same commit make the same commit.
const AUTHOR = {
  GIT_AUTHOR_NAME: "lienzo",
  GIT_AUTHOR_EMAIL: "lienzo@localhost",
  GIT_AUTHOR_DATE: "2000-01-01T00:00:00Z",
  GIT_COMMITTER_NAME: "lienzo",
  GIT_COMMITTER_EMAIL: "lienzo@localhost",
  GIT_COMMITTER_DATE: "2000-01-01T00:00:00Z",
};

// A capture is filed under its commit, so the steps need one of their own, which
// holds the files they made as well as those they changed.
async function commitSteps(dir: string) {
  await exec(dir, ["git", "add", "-A"]);
  await exec(dir, ["git", "commit", "-q", "--allow-empty", "-m", "steps"], { env: AUTHOR });
}

// Runs jobs on this machine, in a clone under `work`.
export function localRunner({ work, install: prepare = installFrom }: Options): Runner {
  return {
    async run({ steps = [], ...job }, store) {
      const dir = await clone(work, job);
      const root = path.resolve(dir, job.root ?? "");
      try {
        await keepSettings(root, job.config);
        const project = await loadProject(root);
        for (const step of steps) {
          const result = await run(project, step.name, step.params);
          if (!result.ok) return { ok: false, reason: `step ${step.name}: ${result.reason}` };
        }
        const changed = await changesOf(dir);
        if (steps.length > 0) await commitSteps(dir);

        await prepare(root);
        const snapped = await snap(project, store);

        return snapped.ok ? { ...snapped, changed } : snapped;
      } finally {
        await rm(dir, { recursive: true, force: true });
        await rm(stateFolder(root), { recursive: true, force: true });
      }
    },
  };
}
