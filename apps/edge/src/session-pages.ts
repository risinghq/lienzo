import { canRead, type AccountEnv } from "./accounts.ts";
import { headOf } from "./branches.ts";
import { grantUrl } from "./claims.ts";
import { findProject, sessionById, type SessionRow } from "./db.ts";
import { formOf } from "./form.ts";
import { credentialsOf, readToken } from "./github.ts";
import { ownProject } from "./projects.ts";
import { refuse } from "./refuse.ts";
import { stateOf } from "./session-state.ts";
import { renderSession } from "./session-view.tsx";
import { askSession, endSession, openSession, placeSession, type SessionEnv } from "./sessions.ts";
import {
  showBusy,
  showEnded,
  showFailed,
  showNotice,
  showStarting,
  STEPS,
} from "./views/opening.tsx";

type SessionPagesEnv = AccountEnv & SessionEnv;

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

// POST /project/<id>/open  form: {branch, end?}: takes a place for a session of
// the project at a branch, and sends the owner to its page, which starts it.
// `end` names the owner's session to end first, since a login has one open at a
// time.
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

  const { branch = "", end = "" } = await formOf(request);
  const token = await readToken(credentialsOf(env)!, project.repo);
  const sha = token && (await headOf(token, project.repo, branch));
  if (!sha) return showNotice(`There is no branch ${branch}`, 422, author, project);

  const last = await ownSession(env, author, end);
  if (last) await endSession(env, last.id);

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

    case "failed":
      return showFailed({ reason: state.reason, base, login: author, project });

    case "over":
      return showEnded({ login: author, project });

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
  if (isWaiting && project && session.sha !== null) {
    const { repo, root, config } = project;
    await openSession(env, id, { repo, sha: session.sha, root, config });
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
