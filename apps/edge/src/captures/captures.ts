import { checkOf, compare } from "@risinghq/lienzo/capture/compare";
import type { Manifest } from "@risinghq/lienzo/capture/store";
import { findProject } from "../records/db.ts";
import { checkRun, credentialsOf, readToken, REPO, type AppEnv } from "../github/github.ts";
import { r2Store } from "../records/r2store.ts";
import { refuse } from "../lib/refuse.ts";
import { reviewPage } from "./review.ts";
import { jobKey, parseJob, runJob } from "./runner.ts";

export type CapturesEnv = AppEnv & {
  CAPTURES: R2Bucket;
  DB: D1Database;
  JOBS: DurableObjectNamespace;
};

const HASH = /^[0-9a-f]{64}$/;
const COMMIT = /^(?:[0-9a-f]{40}|working)$/;

// GET /blobs/<hash>: the PNG, with no token. A page's <img> cannot carry one, so
// a blob is read by its hash alone: the SHA-256 of the PNG cannot be guessed
// without holding the PNG.
export async function showBlob(env: CapturesEnv, hash: string): Promise<Response> {
  if (!HASH.test(hash)) return refuse(400, "not a hash");
  const bytes = await r2Store(env.CAPTURES).getBlob(hash);
  if (!bytes) return refuse(404, "no such blob");

  return new Response(bytes, {
    headers: {
      "content-type": "image/png",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}

// PUT /blobs  body: PNG bytes -> its hash
export async function keepBlob(env: CapturesEnv, request: Request): Promise<Response> {
  const bytes = new Uint8Array(await request.arrayBuffer());

  return new Response(await r2Store(env.CAPTURES).putBlob(bytes));
}

// GET /manifests/<sha> -> the Manifest JSON
export async function showManifest(env: CapturesEnv, commit: string): Promise<Response> {
  if (!COMMIT.test(commit)) return refuse(400, "not a commit");
  const manifest = await r2Store(env.CAPTURES).getManifest(commit);

  return manifest ? Response.json(manifest) : refuse(404, "no such manifest");
}

// PUT /manifests/<sha>  body: Manifest JSON
export async function keepManifest(
  env: CapturesEnv,
  request: Request,
  commit: string,
): Promise<Response> {
  if (!COMMIT.test(commit)) return refuse(400, "not a commit");
  const manifest = (await request.json()) as Manifest;
  if (manifest.commit !== commit) return refuse(400, "the manifest names another commit");
  await r2Store(env.CAPTURES).putManifest(manifest);

  return new Response(null, { status: 204 });
}

// GET /review/<base>/<head>: the page of what head changed.
export async function showReview(env: CapturesEnv, base: string, head: string): Promise<Response> {
  if (!COMMIT.test(base) || !COMMIT.test(head)) return refuse(400, "not a commit");
  const store = r2Store(env.CAPTURES);
  const [before, after] = await Promise.all([store.getManifest(base), store.getManifest(head)]);
  if (!before || !after) return refuse(404, "no such manifest");

  const page = reviewPage(before, after);

  return typeof page === "string"
    ? new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } })
    : refuse(409, page.refused);
}

// What a job takes from the project it names: a job of a repository alone finds
// only the settings that repository commits.
async function projectOf(db: D1Database, id: string) {
  const project = await findProject(db, id);

  return (
    project && {
      repo: `https://github.com/${project.repo}`,
      root: project.root,
      config: project.config,
    }
  );
}

// POST /jobs  body: {project | repo, sha, steps} -> {ok, commit}, once captured
export async function postJob(env: CapturesEnv, request: Request): Promise<Response> {
  const body = (await request.json().catch(() => undefined)) as { project?: unknown } | undefined;
  const id = body?.project;

  const project = typeof id === "string" ? await projectOf(env.DB, id) : undefined;
  if (id !== undefined && !project) return refuse(404, "no such project");

  const parsed = parseJob({ ...body, ...project });
  if (typeof parsed === "string") return refuse(400, parsed);
  const job = { ...parsed, root: project?.root, config: project?.config };

  const container = env.JOBS.get(env.JOBS.idFromName(await jobKey(job)));
  const app = credentialsOf(env);
  const token = app ? await readToken(app, job.repo.replace("https://github.com/", "")) : undefined;
  const ran = await runJob(container, job, r2Store(env.CAPTURES), token);

  return ran.ok ? Response.json(ran) : Response.json(ran, { status: 422 });
}

// POST /checks  body: {repo, base, sha, on?} -> a check run on `on` (default
// sha) linking its review
export async function postCheck(env: CapturesEnv, request: Request): Promise<Response> {
  const body = (await request.json().catch(() => undefined)) as
    | { repo?: string; base?: string; sha?: string; on?: string }
    | undefined;
  const { repo = "", base = "", sha = "", on } = body ?? {};
  if (!REPO.test(repo) || !COMMIT.test(base) || !COMMIT.test(sha)) {
    return refuse(400, "repo is OWNER/NAME, base and sha are commits");
  }
  if (on !== undefined && !COMMIT.test(on)) return refuse(400, "on is a commit");
  const app = credentialsOf(env);
  if (!app) return refuse(501, "no GitHub App");

  const store = r2Store(env.CAPTURES);
  const [before, after] = await Promise.all([store.getManifest(base), store.getManifest(sha)]);
  if (!before || !after) return refuse(404, "no such manifest");
  const comparison = compare(before, after);
  if ("refused" in comparison) return refuse(409, comparison.refused);

  // A verified commit lives only in its container, so GitHub knows the check's
  // commit as `on`, the head of the pull request that carries the edit.
  const url = `${new URL(request.url).origin}/review/${base}/${sha}`;
  const check = { ...checkOf(comparison), url };
  const placed = await checkRun(app, repo, on ?? sha, check).catch((error: Error) => error);
  if (placed instanceof Error) return refuse(502, placed.message);

  return placed ? Response.json({ ok: true }) : refuse(404, "the App is not installed there");
}
