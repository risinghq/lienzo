import { checkOf, compare } from "lienzo/capture/compare";
import type { Manifest } from "lienzo/capture/store";
import { checkRun, openPullRequest, readToken, type Proposal } from "./github.ts";
import { finishLogin, signedIn, startLogin, type LoginEnv } from "./login.ts";
import { r2Store } from "./r2store.ts";
import { jobKey, parseJob, runJob } from "./runner.ts";
import { reviewPage } from "./review.ts";

export type Env = LoginEnv & {
  CAPTURES: R2Bucket;

  // One JobRunner container per distinct job.
  JOBS: DurableObjectNamespace;

  // The GitHub App that reads private repositories. Both are Worker secrets;
  // without them only public repositories are cloned.
  GITHUB_APP_ID?: string;
  GITHUB_APP_KEY?: string;

  // The bearer token every request carries. A Worker secret, never in the repo.
  TOKEN: string;
};

const HASH = /^[0-9a-f]{64}$/;
const COMMIT = /^(?:[0-9a-f]{40}|working)$/;

function authorized(request: Request, token: string): boolean {
  const given = request.headers.get("authorization") ?? "";
  const wanted = `Bearer ${token}`;
  if (token === "" || given.length !== wanted.length) return false;

  let difference = 0;
  for (let index = 0; index < wanted.length; index++) {
    difference |= given.charCodeAt(index) ^ wanted.charCodeAt(index);
  }

  return difference === 0;
}

const refuse = (status: number, message: string) => new Response(message, { status });

// POST /jobs            body: {repo, sha, steps} -> {ok, commit}, once captured
// POST /checks          body: {repo, base, sha, on?} -> a check run on `on` (default sha) linking its review
// POST /proposals       body: {repo, base, branch, title, body, files} -> {ok, url} of the pull request
// PUT /blobs            body: PNG bytes       -> its hash
// GET /blobs/<hash>                           -> the PNG, with no token
// GET /review/<base>/<head>                   -> the page of what head changed
// PUT /manifests/<sha>  body: Manifest JSON
// GET /manifests/<sha>                        -> the Manifest JSON
export async function handle(request: Request, env: Env): Promise<Response> {
  const store = r2Store(env.CAPTURES);
  const [, kind, id, other] = new URL(request.url).pathname.split("/");

  // A page's <img> cannot carry a bearer token, so a blob is read by its hash
  // alone: the SHA-256 of the PNG cannot be guessed without holding the PNG.
  if (kind === "blobs" && request.method === "GET" && id !== undefined) {
    if (!HASH.test(id)) return refuse(400, "not a hash");
    const bytes = await store.getBlob(id);

    return bytes
      ? new Response(bytes, {
          headers: {
            "content-type": "image/png",
            "cache-control": "private, max-age=31536000, immutable",
          },
        })
      : refuse(404, "no such blob");
  }

  if (kind === "_cloud" && id === "login") {
    return startLogin(request, env, new URL(request.url).searchParams.get("next"));
  }
  if (kind === "_cloud" && id === "callback") return finishLogin(request, env);

  // The GitHub login of a browser session; a bearer token has none.
  const author = await signedIn(request, env);

  if (!authorized(request, env.TOKEN)) {
    // A browser signs in rather than carrying a token: it reads a review and
    // proposes an edit, which the pull request credits to its login.
    const review = kind === "review" && request.method === "GET";
    const proposal = kind === "proposals" && request.method === "POST";
    if (proposal && author) {
      // proceeds
    } else if (!review) {
      return refuse(401, "unauthorized");
    } else if (!author) {
      const here = new URL(request.url);
      const login = new URL("/_cloud/login", here);
      login.searchParams.set("next", here.pathname);

      return Response.redirect(login.toString(), 302);
    }
  }

  if (kind === "jobs" && request.method === "POST" && id === undefined) {
    const job = parseJob(await request.json().catch(() => undefined));
    if (typeof job === "string") return refuse(400, job);

    const container = env.JOBS.get(env.JOBS.idFromName(await jobKey(job)));
    const app = env.GITHUB_APP_ID && env.GITHUB_APP_KEY;
    const token = app
      ? await readToken(
          { id: env.GITHUB_APP_ID!, key: env.GITHUB_APP_KEY! },
          job.repo.replace("https://github.com/", ""),
        )
      : undefined;
    const ran = await runJob(container, job, store, token);

    return ran.ok ? Response.json(ran) : Response.json(ran, { status: 422 });
  }

  if (kind === "checks" && request.method === "POST" && id === undefined) {
    const body = (await request.json().catch(() => undefined)) as
      | { repo?: string; base?: string; sha?: string; on?: string }
      | undefined;
    const repo = /^[\w.-]+\/[\w.-]+$/.test(body?.repo ?? "") ? body!.repo! : undefined;
    if (!repo || !COMMIT.test(body?.base ?? "") || !COMMIT.test(body?.sha ?? "")) {
      return refuse(400, "repo is OWNER/NAME, base and sha are commits");
    }
    if (body?.on !== undefined && !COMMIT.test(body.on)) return refuse(400, "on is a commit");
    if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) return refuse(501, "no GitHub App");

    const [base, head] = await Promise.all([
      store.getManifest(body!.base!),
      store.getManifest(body!.sha!),
    ]);
    if (!base || !head) return refuse(404, "no such manifest");
    const comparison = compare(base, head);
    if ("refused" in comparison) return refuse(409, comparison.refused);

    // A verified commit lives only in its container, so GitHub knows the check's
    // commit as `on`, the head of the pull request that carries the edit.
    const placed = await checkRun(
      { id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY },
      repo,
      body!.on ?? body!.sha!,
      {
        ...checkOf(comparison),
        url: `${new URL(request.url).origin}/review/${body!.base}/${body!.sha}`,
      },
    ).catch((error: Error) => error);
    if (placed instanceof Error) return refuse(502, placed.message);

    return placed ? Response.json({ ok: true }) : refuse(404, "the App is not installed there");
  }

  if (kind === "proposals" && request.method === "POST" && id === undefined) {
    const body = (await request.json().catch(() => undefined)) as
      | ({ repo?: string } & Partial<Proposal>)
      | undefined;
    const repo = /^[\w.-]+\/[\w.-]+$/.test(body?.repo ?? "") ? body!.repo! : undefined;
    const ref = /^[\w./-]+$/;
    const files = body?.files;
    if (
      !repo ||
      !ref.test(body?.base ?? "") ||
      !ref.test(body?.branch ?? "") ||
      !body?.title ||
      !Array.isArray(files) ||
      files.length === 0 ||
      files.some((f) => typeof f.content !== "string" || !ref.test(f.path) || f.path.includes(".."))
    ) {
      return refuse(400, "repo, base, branch, title and files are required");
    }
    if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) return refuse(501, "no GitHub App");

    const url = await openPullRequest({ id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }, repo, {
      base: body.base!,
      branch: body.branch!,
      title: body.title,
      body: author
        ? `${body.body ?? ""}\n\nProposed by @${author} in Lienzo.`.trim()
        : (body.body ?? ""),
      files,
    });

    return url ? Response.json({ ok: true, url }) : refuse(404, "the App is not installed there");
  }

  if (kind === "blobs" && request.method === "PUT" && id === undefined) {
    return new Response(await store.putBlob(new Uint8Array(await request.arrayBuffer())));
  }

  if (
    kind === "review" &&
    request.method === "GET" &&
    COMMIT.test(id ?? "") &&
    COMMIT.test(other ?? "")
  ) {
    const [base, head] = await Promise.all([store.getManifest(id!), store.getManifest(other!)]);
    if (!base || !head) return refuse(404, "no such manifest");

    const page = reviewPage(base, head);

    return typeof page === "string"
      ? new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } })
      : refuse(409, page.refused);
  }

  if (kind === "manifests" && id !== undefined && COMMIT.test(id)) {
    if (request.method === "PUT") {
      const manifest = (await request.json()) as Manifest;
      if (manifest.commit !== id) return refuse(400, "the manifest names another commit");
      await store.putManifest(manifest);

      return new Response(null, { status: 204 });
    }

    if (request.method === "GET") {
      const manifest = await store.getManifest(id);

      return manifest ? Response.json(manifest) : refuse(404, "no such manifest");
    }
  }

  return refuse(404, "not found");
}

export default { fetch: handle } satisfies ExportedHandler<Env>;
