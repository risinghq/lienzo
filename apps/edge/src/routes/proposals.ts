import type { Change } from "@risinghq/lienzo/checkout/change";
import type { Caller } from "./access.ts";
import { canRead, type AccountEnv } from "../people/accounts.ts";
import { changesIn } from "../records/changed.ts";
import { sessionById } from "../records/db.ts";
import { digestOf } from "../records/drafts.ts";
import { credentialsOf, openPullRequest, REPO, type Proposal } from "../github/github.ts";
import { refuse } from "../lib/refuse.ts";
import {
  askSession,
  endSession,
  sessionObject,
  startSession,
  type SessionEnv,
} from "../sessions/sessions.ts";

type ProposalsEnv = AccountEnv & SessionEnv;

const SESSION = /^[0-9a-f]{32}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const REF = /^[\w./-]+$/;

const jsonOf = (request: Request): Promise<unknown> => request.json().catch(() => undefined);

// Opens a pull request of `files` against `base`, credited to the signed-in
// login. A login must read the repository; the Worker's token need not.
async function propose(
  env: ProposalsEnv,
  { author, isService }: Caller,
  value: unknown,
): Promise<Response> {
  const body = value as ({ repo?: string } & Partial<Proposal>) | undefined;
  const { repo = "", base = "", branch = "", title, body: text = "", sha } = body ?? {};
  const files = changesIn(body?.files);
  const isNamed = REPO.test(repo) && REF.test(base) && REF.test(branch) && Boolean(title);
  if (!isNamed || !files || files.length === 0) {
    return refuse(400, "repo, base, branch, title and files are required");
  }
  if (sha !== undefined && !COMMIT.test(sha)) return refuse(400, "sha is a full commit");

  const app = credentialsOf(env);
  if (!app) return refuse(501, "no GitHub App");
  if (!isService && !(author && (await canRead(env, author, repo)))) {
    return refuse(403, `${author ?? "nobody"} cannot read ${repo}`);
  }

  const url = await openPullRequest(app, repo, {
    base,
    branch,
    title: title!,
    body: author ? `${text}\n\nProposed by @${author} in Lienzo.`.trim() : text,
    files,
    sha,
  });

  return url ? Response.json({ ok: true, url }) : refuse(404, "the App is not installed there");
}

// POST /proposals  body: {repo, base, branch, title, body, files, sha?} -> {ok, url}
export async function postProposal(
  env: ProposalsEnv,
  caller: Caller,
  request: Request,
): Promise<Response> {
  return propose(env, caller, await jsonOf(request));
}

// POST /sessions  body: {repo, sha} -> {ok, id, url} of a running canvas
export async function postSession(
  env: ProposalsEnv,
  { author, isService }: Caller,
  request: Request,
): Promise<Response> {
  const body = (await jsonOf(request)) as { repo?: string; sha?: string } | undefined;
  const { repo = "", sha = "" } = body ?? {};
  if (!REPO.test(repo) || !COMMIT.test(sha)) {
    return refuse(400, "repo is OWNER/NAME, sha is a full commit");
  }
  if (!isService && !(author && (await canRead(env, author, repo)))) {
    return refuse(403, `${author ?? "nobody"} cannot read ${repo}`);
  }

  const { hostname } = new URL(request.url);
  const started = await startSession(env, hostname, { repo, sha, owner: author });
  if (started.ok) return Response.json({ ok: true, id: started.id, url: started.url });

  return Response.json(
    { ok: false, reason: started.reason, open: started.open?.id },
    { status: started.status },
  );
}

// Why `caller` may not act on the session of `id`, if it may not.
async function refusal(
  env: ProposalsEnv,
  { author, isService }: Caller,
  id: string,
): Promise<Response | undefined> {
  if (!SESSION.test(id)) return refuse(400, "not a session");
  if (isService) return undefined;

  return (await sessionById(env.DB, id))?.owner === author
    ? undefined
    : refuse(403, "this session is not yours");
}

// POST /sessions/<id>/end
export async function postEnd(env: ProposalsEnv, caller: Caller, id: string): Promise<Response> {
  const refused = await refusal(env, caller, id);
  if (refused) return refused;
  await endSession(env, id);

  return Response.json({ ok: true });
}

// POST /sessions/<id>/proposal  body: {base, branch, title, body?}: a pull
// request of what the session changed.
export async function proposeSession(
  env: ProposalsEnv,
  caller: Caller,
  request: Request,
  id: string,
): Promise<Response> {
  const refused = await refusal(env, caller, id);
  if (refused) return refused;

  const answer = await askSession(env, id, "/changed");
  if (!answer.ok) return refuse(answer.status, await answer.text());
  const { repo, sha, changed } = (await answer.json()) as {
    repo: string;
    sha: string;
    changed: Change[];
  };
  const given = (await jsonOf(request)) as Partial<Proposal> | undefined;

  const proposed = await propose(env, caller, {
    ...given,
    repo: repo.replace("https://github.com/", ""),
    files: changed,
    sha,
  });
  if (proposed.ok) await sessionObject(env, id).settle(await digestOf(changed));

  return proposed;
}
