import { checkOf, compare } from "@risinghq/lienzo/capture/compare";
import type { Manifest } from "@risinghq/lienzo/capture/store";
import { checkRun, openPullRequest, readToken, type Proposal } from "./github.ts";
import { canRead, cliConfig, exchange, identify, type AccountEnv } from "./accounts.ts";
import { finishLogin, startLogin } from "./login.ts";
import { openProject, projectPage, sessionPage } from "./pages.tsx";
import { askSession, endSession, startSession, type SessionHolder } from "./sessions.ts";
import type { EpochHolder } from "./epoch.ts";
import { serveSession, sessionOf } from "./hosts.ts";
import { sessionById } from "./db.ts";
import { connectShare, hostLink, revoke, startShare } from "./shares.ts";
import { createProject, listProjects, showProject } from "./projects.ts";
import { dashboard, importRepository } from "./dashboard.tsx";
import { startSample } from "./sample.tsx";
import { r2Store } from "./r2store.ts";
import { jobKey, parseJob, runJob } from "./runner.ts";
import { reviewPage } from "./review.ts";

export type Env = AccountEnv & {
  CAPTURES: R2Bucket;

  SITE: Fetcher;

  // One JobRunner container per distinct job.
  JOBS: DurableObjectNamespace;

  // One SessionRunner container per authoring session.
  SESSIONS: DurableObjectNamespace<SessionHolder>;

  // One ShareRoom per shared dev server.
  SHARES: DurableObjectNamespace<EpochHolder>;

  // The GitHub App that reads private repositories. Both are Worker secrets;
  // without them only public repositories are cloned.
  GITHUB_APP_ID?: string;
  GITHUB_APP_KEY?: string;

  // The bearer token every request carries. A Worker secret, never in the repo.
  TOKEN: string;

  // The host of the API. Any other host that reaches the Worker and is not a
  // session's goes on to its origin.
  UI_HOST?: string;

  // `owner/name@sha`: the public repository "Try the sample" opens. Without it
  // the sample is off.
  SAMPLE?: string;
};

const HASH = /^[0-9a-f]{64}$/;
const COMMIT = /^(?:[0-9a-f]{40}|working)$/;

// The pages and files of apps/site. Every other path is the API's.
const SITE_PATH = /^\/(?:(?:canvas|agents|start)?$|(?:assets|playground)\/)/;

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

const REPO = /^[\w.-]+\/[\w.-]+$/;
const SESSION = /^[0-9a-f]{32}$/;

// Opens a pull request of `files` against `base`, credited to the signed-in
// login. A `guest` is a login, not the Worker's token: it must read the repo.
async function propose(
  env: Env,
  author: string | undefined,
  guest: boolean,
  value: unknown,
): Promise<Response> {
  const body = value as ({ repo?: string } & Partial<Proposal>) | undefined;
  const repo = REPO.test(body?.repo ?? "") ? body!.repo! : undefined;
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
  if (guest && !(author && (await canRead(env, author, repo)))) {
    return refuse(403, `${author ?? "nobody"} cannot read ${repo}`);
  }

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

  const session = await sessionOf(env, request);
  if (session) return serveSession(request, env, session);

  const { pathname } = new URL(request.url);
  if (request.method === "GET" && SITE_PATH.test(pathname)) return env.SITE.fetch(request);

  const [, kind, id, other] = pathname.split("/");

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

  // `lienzo login` reaches these before it has a token.
  if (kind === "cli" && id === undefined && request.method === "GET") return cliConfig(env);
  if (kind === "cli" && id === "token" && request.method === "POST") return exchange(request, env);

  if (kind === "sample" && id === undefined && request.method === "POST") {
    return startSample(env, request);
  }

  // The GitHub login a browser's cookie or a CLI token stands for; the
  // Worker's own TOKEN has none.
  const author = await identify(request, env);

  // The pages of a signed-in person; each sends a visitor to sign in.
  if (kind === "app" && id === undefined && request.method === "GET") {
    return dashboard(env, author, request);
  }
  if (kind === "app" && id === "import" && request.method === "POST") {
    return importRepository(env, author, request);
  }
  if (kind === "project" && id !== undefined && request.method === "GET" && other === undefined) {
    return projectPage(env, author, request, id);
  }
  if (kind === "project" && id !== undefined && other === "open" && request.method === "POST") {
    return openProject(env, author, request, id);
  }
  if (kind === "session" && id !== undefined && request.method === "GET") {
    return sessionPage(env, author, request, id);
  }

  if (kind === "shares" && request.method === "POST" && id === undefined) {
    return startShare(env, request);
  }
  if (kind === "shares" && other === "connect" && request.method === "GET") {
    return connectShare(env, request, id!);
  }
  // lienzo 0.1.2 and older ask for a share's link under /shares.
  if ((kind === "hosts" || kind === "shares") && other === "link" && request.method === "POST") {
    return hostLink(env, request, id!);
  }
  if (kind === "hosts" && other === "revoke" && request.method === "POST") {
    return revoke(env, request, id!);
  }

  const guest = !authorized(request, env.TOKEN);
  if (guest) {
    // A person signs in rather than carrying the Worker's token: they read a
    // review, propose an edit, which the pull request credits to their login,
    // and own projects.
    const review = kind === "review" && request.method === "GET";
    const proposal = (kind === "proposals" || kind === "sessions") && request.method === "POST";
    if ((proposal || kind === "projects") && author) {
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

  if (kind === "projects") {
    if (!author) return refuse(403, "projects belong to a signed-in login");
    if (request.method === "POST" && id === undefined) return createProject(env, author, request);
    if (request.method === "GET" && id === undefined) return listProjects(env, author);
    if (request.method === "GET" && id !== undefined) return showProject(env, author, id);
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
    return propose(env, author, guest, await request.json().catch(() => undefined));
  }

  if (kind === "sessions" && request.method === "POST" && id === undefined) {
    const body = (await request.json().catch(() => undefined)) as
      | { repo?: string; sha?: string }
      | undefined;
    if (!REPO.test(body?.repo ?? "") || !/^[0-9a-f]{40}$/.test(body?.sha ?? "")) {
      return refuse(400, "repo is OWNER/NAME, sha is a full commit");
    }

    if (guest && !(author && (await canRead(env, author, body!.repo!)))) {
      return refuse(403, `${author ?? "nobody"} cannot read ${body!.repo}`);
    }

    const started = await startSession(env, new URL(request.url).hostname, {
      repo: body!.repo!,
      sha: body!.sha!,
      owner: author,
    });
    if (started.ok) return Response.json({ ok: true, id: started.id, url: started.url });

    return Response.json(
      { ok: false, reason: started.reason, open: started.open?.id },
      { status: started.status },
    );
  }

  const isOnSession = kind === "sessions" && (other === "proposal" || other === "end");
  if (isOnSession && request.method === "POST") {
    if (!SESSION.test(id ?? "")) return refuse(400, "not a session");
    if (guest && (await sessionById(env.DB, id!))?.owner !== author) {
      return refuse(403, "this session is not yours");
    }
    if (other === "end") {
      await endSession(env, id!);

      return Response.json({ ok: true });
    }

    const changes = await askSession(env, id!, "/changed");
    if (!changes.ok) return refuse(changes.status, await changes.text());
    const { repo, changed } = (await changes.json()) as {
      repo: string;
      changed: { path: string; content: string }[];
    };
    const given = (await request.json().catch(() => undefined)) as Partial<Proposal> | undefined;

    return propose(env, author, guest, {
      ...given,
      repo: repo.replace("https://github.com/", ""),
      files: changed,
    });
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

// The route `*.rising.sh/*` also catches hosts this Worker does not own, since
// a route may only wildcard the start of a hostname. Those go on to their origin.
export default {
  async fetch(request, env) {
    if (!env.UI_HOST || new URL(request.url).hostname === env.UI_HOST) return handle(request, env);

    const session = await sessionOf(env, request);

    return session ? serveSession(request, env, session) : fetch(request);
  },
} satisfies ExportedHandler<Env>;
