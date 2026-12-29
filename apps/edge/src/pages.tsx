import { canRead, type AccountEnv } from "./accounts.ts";
import { findProject, sessionById } from "./db.ts";
import { grantUrl } from "./hosts.ts";
import { readToken } from "./github.ts";
import { endSession, startSession, type SessionEnv } from "./sessions.ts";
import { renderSession } from "./session-view.tsx";
import { Busy, Notice, ProjectView, render } from "./views.tsx";

const REF = /^[\w./-]+$/;
const FULL = /^[0-9a-f]{40}$/;
const SESSION = /^[0-9a-f]{32}$/;

const notice = (text: string, status: number) => render(<Notice text={text} />, status);

export const login = (request: Request) => {
  const here = new URL(request.url);
  const to = new URL("/_cloud/login", here);
  to.searchParams.set("next", here.pathname);

  return Response.redirect(to.toString(), 302);
};

type Resolved = { sha: string; base: string };

// The commit a project opens at, and the branch a proposal targets. No ref is
// the repo's default branch; a full sha is itself.
export async function resolveRef(
  env: AccountEnv,
  repo: string,
  ref?: string,
): Promise<Resolved | string> {
  if (ref !== undefined && ref !== "" && !REF.test(ref)) return "not a ref";
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) return "no GitHub App";

  const token = await readToken({ id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }, repo);
  if (!token) return `the Lienzo App is not installed on ${repo}`;
  const get = (path: string) =>
    fetch(`https://api.github.com/repos/${repo}${path}`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "user-agent": "lienzo-edge",
        "x-github-api-version": "2022-11-28",
      },
    });

  const fallback = async (): Promise<string | undefined> => {
    const info = await get("");

    return info.ok ? ((await info.json()) as { default_branch: string }).default_branch : undefined;
  };

  const wanted = ref || (await fallback());
  if (!wanted) return `cannot read ${repo}`;
  const commit = await get(`/commits/${encodeURIComponent(wanted)}`);
  if (!commit.ok) return `no ref ${wanted} in ${repo}`;

  const { sha } = (await commit.json()) as { sha: string };
  const base = FULL.test(wanted) ? ((await fallback()) ?? wanted) : wanted;

  return { sha, base };
}

// GET /project/<id>: the owner's page for a project, with the form that opens it.
export async function projectPage(
  env: AccountEnv,
  author: string | undefined,
  request: Request,
  id: string,
): Promise<Response> {
  if (!author) return login(request);
  const project = await findProject(env.DB, id);
  if (!project || project.owner !== author) return notice("No such project.", 404);

  return render(
    <ProjectView id={project.id} repo={project.repo} root={project.root} config={project.config} />,
  );
}

// POST /project/<id>/open  form: {ref?, end?}: starts a session of the project
// at a ref, and sends the owner to its page. `end` names the owner's session to
// end first, since a login has one open at a time.
export async function openProject(
  env: AccountEnv & SessionEnv,
  author: string | undefined,
  request: Request,
  id: string,
): Promise<Response> {
  if (!author) return login(request);
  const project = await findProject(env.DB, id);
  if (!project || project.owner !== author) return notice("No such project.", 404);
  if (!(await canRead(env, author, project.repo))) {
    return notice(`${author} cannot read ${project.repo}.`, 403);
  }

  const form = await request.formData().catch(() => undefined);
  const field = (name: string) => {
    const value = form?.get(name);

    return typeof value === "string" ? value : undefined;
  };
  const ref = field("ref");
  const resolved = await resolveRef(env, project.repo, ref);
  if (typeof resolved === "string") return notice(resolved, 422);

  const last = await sessionById(env.DB, field("end") ?? "");
  if (last?.owner === author) await endSession(env, last.id);

  const { hostname } = new URL(request.url);
  const started = await startSession(env, hostname, {
    repo: project.repo,
    sha: resolved.sha,
    owner: author,
    base: resolved.base,
    root: project.root,
    config: project.config,
  });
  if (started.ok) {
    return Response.redirect(new URL(`/session/${started.id}`, request.url).toString(), 303);
  }
  if (!started.open) return notice(started.reason, started.status);

  return render(<Busy open={started.open} project={project.id} at={ref} />, started.status);
}

// GET /session/<id>: the signed-in shell around a session's own host, for the
// session's owner. The frame opens the host through a
// short-lived grant link; the shell adds the proposal button, which acts as the
// signed-in login.
export async function sessionPage(
  env: AccountEnv,
  author: string | undefined,
  request: Request,
  id: string,
): Promise<Response> {
  if (!author) return login(request);
  if (!SESSION.test(id)) return notice("Not a session.", 400);

  const session = await sessionById(env.DB, id);
  if (!session || session.owner !== author) return notice("No such session.", 404);
  if (!env.SESSION_SECRET) return notice("No login.", 501);

  const { base, canvas } = session;
  if (base === null) return notice("This session was not opened from a project.", 404);
  if (canvas === null) {
    return notice("This session is still starting. Reload the page in a moment.", 409);
  }

  const { hostname } = new URL(request.url);
  const domain = hostname.split(".").slice(1).join(".");
  const frame = await grantUrl(env.SESSION_SECRET, session, "editor", domain, canvas);

  return renderSession({ id, login: author, base, frame });
}
