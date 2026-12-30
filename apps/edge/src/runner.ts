import type { Manifest, Store } from "@risinghq/lienzo/capture/store";
import type { Config } from "@risinghq/lienzo/config";

export type Job = {
  repo: string;
  sha: string;
  steps?: { name: string; params: Record<string, string> }[];

  // The folder of the repository the project lives in, and its settings.
  root?: string;
  config?: Config;
};

// `changed` is what the job's steps wrote, ready for a proposal to commit.
export type Ran =
  | { ok: true; commit: string; changed: { path: string; content: string }[] }
  | { ok: false; reason: string };

// Anything that answers HTTP for one container: a Durable Object stub.
export type Container = { fetch(request: Request): Promise<Response> };

const HEX = /^[0-9a-f]+$/;

// A job that is a plain value, or the reason it is not. Only a public https
// repository can be cloned: the container holds no credential.
export function parseJob(value: unknown): Job | string {
  const job = value as Partial<Job> | null;
  if (
    typeof job?.repo !== "string" ||
    !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(job.repo)
  ) {
    return "repo is a https://github.com/OWNER/NAME URL";
  }
  if (typeof job.sha !== "string" || job.sha.length !== 40 || !HEX.test(job.sha)) {
    return "sha is a full 40-character commit";
  }
  if (job.steps !== undefined && !Array.isArray(job.steps)) return "steps is an array";

  return { repo: job.repo, sha: job.sha, steps: job.steps };
}

// The same job always names the same container, so a repeat reuses its clone.
export async function jobKey(job: Job): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(job));
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function bytesOf(container: Container, path: string): Promise<Uint8Array> {
  const answer = await container.fetch(new Request(`http://job${path}`));
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`);

  return new Uint8Array(await answer.arrayBuffer());
}

// Runs the job in the container, then moves its capture into `store`. The
// container keeps no credential, so it cannot write there itself.
// `token` reads the job's repository, for one that is private.
export async function runJob(
  container: Container,
  job: Job,
  store: Store,
  token?: string,
): Promise<Ran> {
  const ran = await container.fetch(
    new Request("http://job/run", { method: "POST", body: JSON.stringify({ ...job, token }) }),
  );
  if (!ran.ok) {
    const failed = (await ran.json().catch(() => undefined)) as { reason?: string } | undefined;
    return { ok: false, reason: failed?.reason ?? `the container answered ${ran.status}` };
  }

  const { commit, changed } = (await ran.json()) as {
    commit: string;
    changed: { path: string; content: string }[];
  };
  const manifest = JSON.parse(
    new TextDecoder().decode(await bytesOf(container, `/manifests/${commit}`)),
  ) as Manifest;

  await Promise.all(
    Object.values(manifest.frames).map(async ({ png }) => {
      const stored = await store.putBlob(await bytesOf(container, `/blobs/${png}`));
      if (stored !== png) throw new Error(`blob ${png} arrived as ${stored}`);
    }),
  );
  await store.putManifest(manifest);

  return { ok: true, commit, changed: changed ?? [] };
}
