import { chmod, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { diskStore, type Store } from "../capture/manifest.ts";
import { JOB_LIMIT_MS, type Done, type Job, type Runner } from "./job.ts";

type Options = {
  // The image `lienzo job` runs in: the Dockerfile's `job` target, its default.
  image: string;

  // Stops a job that runs longer, in milliseconds.
  timeout?: number;

  memory?: string;
  cpus?: string;
};

// The arguments of the `docker run` for a job. The container gets no
// environment, no capabilities and a bounded process count, memory and CPU.
// It keeps the default network, because install reaches the package registry.
export function runArgs(
  name: string,
  folder: string,
  job: Job,
  { image, memory = "4g", cpus = "2" }: Options,
): string[] {
  return [
    "run",
    "--rm",
    "--name",
    name,
    "--memory",
    memory,
    "--cpus",
    cpus,
    "--pids-limit",
    "1024",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "-v",
    `${folder}:/store`,
    image,
    "lienzo",
    "job",
    "--root",
    "/store",
    "--repo",
    job.repo,
    "--sha",
    job.sha,
    "--steps",
    JSON.stringify(job.steps ?? []),
    ...(job.root ? ["--folder", job.root] : []),
    ...(job.config === undefined ? [] : ["--config", JSON.stringify(job.config)]),
  ];
}

async function docker(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const child = Bun.spawn(["docker", ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  return { code, out: out.trim(), err: err.trim() };
}

// Copies a manifest and the PNGs it names from one store to another.
async function copy(from: Store, to: Store, commit: string): Promise<Done> {
  const manifest = await from.getManifest(commit);
  if (!manifest) return { ok: false, reason: `the job left no capture of ${commit}` };

  for (const frame of Object.values(manifest.frames)) {
    const bytes = await from.getBlob(frame.png);
    if (!bytes) return { ok: false, reason: `the job left no PNG ${frame.png}` };
    await to.putBlob(bytes);
  }
  await to.putManifest(manifest);

  return { ok: true, manifest };
}

// Runs each job in its own container. The repository must be one the
// container can clone, such as an https URL.
export function dockerRunner(options: Options): Runner {
  const { timeout = JOB_LIMIT_MS } = options;

  return {
    async run(job, store) {
      const folder = await mkdtemp(path.join(os.tmpdir(), "lienzo-job-"));
      // The container's user is not the host's, and the folder holds one job.
      await chmod(folder, 0o777);
      const name = `lienzo-job-${path.basename(folder)}`;

      try {
        const ran = docker(runArgs(name, folder, job, options));
        const timer = setTimeout(() => void docker(["kill", name]), timeout);
        const { code, out, err } = await ran.finally(() => clearTimeout(timer));

        if (code !== 0) return { ok: false, reason: err || `docker exited ${code}` };

        return await copy(diskStore(folder), store, out.split("\n").at(-1)!);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
  };
}
