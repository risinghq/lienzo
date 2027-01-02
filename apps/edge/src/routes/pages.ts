import { canRead, type AccountEnv } from "../people/accounts.ts";
import { branchesOf } from "../github/branches.ts";
import {
  recentProjects,
  removeProject,
  saveCommands,
  saveNetwork,
  type Project,
} from "../records/db.ts";
import { draftsOf, dropDraft, dropDraftsOf } from "../records/drafts.ts";
import { formOf } from "../lib/form.ts";
import { credentialsOf } from "../github/github.ts";
import { openSessionOf } from "../records/hours.ts";
import { folderOf } from "../github/inspect.ts";
import { githubToken, toLogin } from "../people/login.ts";
import { networkIn } from "../lib/network.ts";
import { importProject, ownProject } from "./projects.ts";
import { reachOf } from "../github/reach.ts";
import { showNotice } from "../views/opening.tsx";
import { showProject, showSettings, type Answer } from "../views/project.tsx";
import { showApps, showProjects } from "../views/projects.tsx";
import { showRepositories } from "../views/repositories.tsx";

type PagesEnv = AccountEnv & { CAPTURES: R2Bucket };

const redirect = (request: Request, path: string) =>
  Response.redirect(new URL(path, request.url).toString(), 303);

export const notFoundPage = () => showNotice("There is no page at this address", 404);

const noProject = (author: string) => showNotice("There is no such project", 404, author);

// The repositories to choose a project from. GitHub names them only for the
// person's own token, so one it no longer takes sends them to sign in again.
async function repositories(
  env: AccountEnv,
  author: string,
  request: Request,
  problem?: { reason: string; status: number },
): Promise<Response> {
  const token = await githubToken(request, env);
  const [projects, reach] = await Promise.all([
    recentProjects(env.DB, author),
    token && reachOf(token, new URL(request.url).searchParams),
  ]);
  if (!reach) {
    return problem ? showNotice(problem.reason, problem.status, author) : toLogin(request);
  }

  const added = new Set(projects.map((project) => project.repo));
  const isFirst = projects.length === 0;

  return showRepositories(
    { login: author, reach, added, isFirst, problem: problem?.reason },
    problem?.status,
  );
}

// GET /app: the signed-in person's projects, or the repositories to choose the
// first one from.
export async function projectsPage(
  env: AccountEnv,
  author: string,
  request: Request,
): Promise<Response> {
  const [projects, open] = await Promise.all([
    recentProjects(env.DB, author),
    openSessionOf(env.DB, author, Date.now()),
  ]);

  return projects.length === 0
    ? repositories(env, author, request)
    : showProjects({ login: author, projects, running: open?.project ?? null });
}

// GET /app/new?account=: the repositories of one GitHub account. GitHub returns
// here from an installation, with `installation_id` and `setup_action`.
export const newProjectPage = (env: AccountEnv, author: string, request: Request) =>
  repositories(env, author, request);

// POST /app/new  form: {repo, root?}: opens the project of the repository's app,
// or asks which when it holds several.
export async function addRepository(
  env: AccountEnv,
  author: string,
  request: Request,
): Promise<Response> {
  const { repo, root } = await formOf(request);
  const imported = await importProject(env, author, repo, root);
  if (!imported.ok) return repositories(env, author, request, imported);

  return "apps" in imported
    ? showApps({ login: author, repo: repo!, apps: imported.apps })
    : redirect(request, `/project/${imported.id}`);
}

// GET /project/<id>?q=: the branches the owner can open, those whose name holds
// `q` when it is given.
export async function projectPage(
  env: PagesEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const project = await ownProject(env, author, id);
  if (!project) return noProject(author);

  // A person who lost the repository must not go on reading its branches.
  if (!(await canRead(env, author, project.repo))) {
    return showNotice(`You cannot read ${project.repo}`, 403, author);
  }

  const search = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  const [branches, open, kept] = await Promise.all([
    branchesOf(credentialsOf(env)!, project.repo, search),
    openSessionOf(env.DB, author, Date.now()),
    draftsOf(env.CAPTURES, project.id),
  ]);
  const session = open?.project === project.id ? open : undefined;

  // The running session goes on saving its own.
  const drafts = kept.filter((draft) => draft.base !== session?.base);

  return showProject({ login: author, project, branches, search, session, drafts });
}

async function settingsOf(env: AccountEnv, author: string, project: Project, answer: Answer) {
  // A project whose repository is gone can still be removed here.
  const app = credentialsOf(env);
  const isReadable = await canRead(env, author, project.repo);
  const folder = app && isReadable ? await folderOf(app, project.repo, project.root) : undefined;

  return showSettings({ login: author, project, folder, answer }, answer.refused ? 400 : 200);
}

// GET /project/<id>/settings
export async function settingsPage(
  env: AccountEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const project = await ownProject(env, author, id);
  if (!project) return noProject(author);

  const saved = new URL(request.url).searchParams.get("saved");

  return settingsOf(env, author, project, { saved });
}

// POST /project/<id>/settings  form: {dev, install}
export async function saveSettings(
  env: AccountEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const project = await ownProject(env, author, id);
  if (!project) return noProject(author);

  const { dev, install } = await formOf(request);
  await saveCommands(env.DB, id, {
    dev: dev || project.config.dev,
    install: install || undefined,
  });

  return redirect(request, `/project/${id}/settings?saved=commands`);
}

// POST /project/<id>/network  form: {hosts}
export async function saveHosts(
  env: AccountEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const project = await ownProject(env, author, id);
  if (!project) return noProject(author);

  const { hosts: typed = "" } = await formOf(request);
  const network = networkIn(typed);
  if (!network.ok) {
    return settingsOf(env, author, project, { refused: { typed, reason: network.reason } });
  }
  await saveNetwork(env.DB, id, network.hosts);

  return redirect(request, `/project/${id}/settings?saved=network`);
}

// POST /project/<id>/remove
export async function removeOwnProject(
  env: PagesEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const project = await ownProject(env, author, id);
  if (!project) return noProject(author);
  await removeProject(env.DB, id);
  await dropDraftsOf(env.CAPTURES, id);

  return redirect(request, "/app");
}

// POST /project/<id>/discard  form: {branch}: forgets what the sessions of the
// branch changed and nobody proposed.
export async function discardDraft(
  env: PagesEnv,
  author: string,
  request: Request,
  id: string,
): Promise<Response> {
  const project = await ownProject(env, author, id);
  if (!project) return noProject(author);

  const { branch = "" } = await formOf(request);
  await dropDraft(env.CAPTURES, { project: id, base: branch });

  return redirect(request, `/project/${id}`);
}
