import { canRead, type AccountEnv } from "../people/accounts.ts";
import { headOf } from "../github/branches.ts";
import { grantUrl } from "../hosts/claims.ts";
import { findProject, sessionById, type SessionRow } from "../records/db.ts";
import { draftChanges, draftCommit, dropDraft } from "../records/drafts.ts";
import { formOf } from "../lib/form.ts";
import { credentialsOf, readToken } from "../github/github.ts";
import { ownProject } from "./projects.ts";
import { refuse } from "../lib/refuse.ts";
import { stateOf } from "../records/session-state.ts";
import { renderSession } from "../views/session-view.tsx";
import {
  askSession,
  endSession,
  openSession,
  placeSession,
  type SessionEnv,
} from "../sessions/sessions.ts";
import {
  showBusy,
  showEnded,
  showFailed,
  showNotice,
  showStarting,
  STEPS,
} from "../views/opening.tsx";

type SessionPagesEnv = AccountEnv & SessionEnv & { CAPTURES: R2Bucket };

const redirect = (request: Request, path: string) =>
  Response.redirect(new URL(path, request.url).toString(), 303);

// The hosted session of `id`, when `author` owns it.
async function ownSession(
  env: SessionPagesEnv,
  author: string,
  id: string,
): Promise<SessionRow | undefined> {
  const session = await sessionById(env.DB, id);

  return session?.owner === author ? session : undefined;
}

// The newest commit of a branch, or undefined when there is no such branch.
async function newestOf(env: SessionPagesEnv, repo: string, branch: string) {
  const token = await readToken(credentialsOf(env)!, repo);

  return token && headOf(token, repo, branch);
}

// POST /project/<id>/open  form: {branch, end?, fresh?}: takes a place for a
// session of the project at a branch, and sends the owner to its page, which
// starts it. A branch with a draft opens at the draft's commit, and `fresh`
// discards the draft. `end` names the owner's session to end first, since a
// login has one open at a time.
export async function openProject(
  env: SessionPagesEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const project = await ownProject(env, author, id);
  if (!project) return showNotice("There is no such project", 404, author);
  if (!(await canRead(env, author, project.repo))) {
    return showNotice(`You cannot read ${project.repo}`, 403, author, project);
  }

  const { branch = "", end = "", fresh } = await formOf(request);

  // Ending a session saves its draft, which may be the one to open.
  const last = await ownSession(env, author, end);
  if (last) await endSession(env, last.id);

  const draft = { project: project.id, base: branch };
  if (fresh) await dropDraft(env.CAPTURES, draft);
  const sha =
    (await draftCommit(env.CAPTURES, draft)) ?? (await newestOf(env, project.repo, branch));
  if (!sha) return showNotice(`There is no branch ${branch}`, 422, author, project);

  const place = { repo: project.repo, sha, owner: author, base: branch, project: project.id };
  const placed = await placeSession(env, place);
  if (placed.ok) return redirect(request, `/session/${placed.id}`);

  const { open, reason, status } = placed;
  if (!open) return showNotice(reason, status, author, project);

  const isSame = open.project === project.id && open.base === branch;

  return isSame
    ? redirect(request, `/session/${open.id}`)
    : showBusy({ open, branch, login: author, project });
}

// GET /session/<id>: the signed-in shell around a session's own host, for the
// session's owner. The frame opens the host through a short-lived grant link;
// the shell adds the proposal button, which acts as the signed-in login. Before
// the canvas runs, and after, it says so.
export async function sessionPage(
  env: SessionPagesEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const session = await ownSession(env, author, id);
  if (!session) return showNotice("There is no such session", 404, author);
  if (!env.SESSION_SECRET) return showNotice("Signing in is off here", 501);

  const { base } = session;
  if (base === null) {
    return showNotice("This session was not opened from a project", 404, author);
  }

  const project = session.project ? await findProject(env.DB, session.project) : undefined;
  const state = stateOf(session, Date.now());

  switch (state.at) {
    case "waiting":
      return project
        ? showStarting({ id, base, login: author, project })
        : showNotice("The project was removed", 404, author);

    case "failed": {
      const draft = project && (await draftCommit(env.CAPTURES, { project: project.id, base }));

      return showFailed({
        reason: state.reason,
        base,
        login: author,
        project,
        hasDraft: draft !== undefined,
      });
    }

    case "over":
      return showEnded({ login: author, project, base });

    case "running": {
      const { hostname } = new URL(request.url);
      const domain = hostname.split(".").slice(1).join(".");
      const host = { label: session.label, epoch: session.epoch, login: author };
      const frame = await grantUrl(env.SESSION_SECRET, host, "editor", domain, state.canvas);

      return renderSession({ id, login: author, base, frame, project });
    }
  }
}

// POST /session/<id>/start: starts the container of a placed session, and
// answers once the canvas runs or did not start. Its page then shows which.
export async function startOwnSession(
  env: SessionPagesEnv,
  author: string,
  id: string,
): Promise<Response> {
  const session = await ownSession(env, author, id);
  if (!session) return refuse(404, "no such session");

  const isWaiting = stateOf(session, Date.now()).at === "waiting";
  const project = session.project ? await findProject(env.DB, session.project) : undefined;
  const { sha, base } = session;
  if (isWaiting && project && sha !== null && base !== null) {
    const { repo, root, config } = project;
    const changed = await draftChanges(env.CAPTURES, { project: project.id, base }, sha);
    await openSession(env, id, { repo, sha, root, config, changed });
  }

  return Response.json({ ok: true });
}

// GET /session/<id>/step: what the start of the session is doing, for the page
// that waits for it. The container runs the project's code, so what it says is
// checked.
export async function stepOfSession(
  env: SessionPagesEnv,
  author: string,
  id: string,
): Promise<Response> {
  const session = await ownSession(env, author, id);
  if (!session) return refuse(404, "no such session");

  const answer = await askSession(env, id, "/step");
  const { step } = answer.ok ? ((await answer.json()) as { step?: unknown }) : {};

  return Response.json({ step: STEPS.find((name) => name === step) ?? null });
}

// POST /session/<id>/end: ends the session and goes back to its project.
export async function endOwnSession(
  env: SessionPagesEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const session = await ownSession(env, author, id);
  if (!session) return showNotice("There is no such session", 404, author);
  await endSession(env, id);

  return redirect(request, session.project ? `/project/${session.project}` : "/app");
}
