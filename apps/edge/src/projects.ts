import { parseConfig } from "lienzo/config";
import { canRead, type AccountEnv } from "./accounts.ts";
import { findProject, projectsOf, saveProject } from "./db.ts";

const REPO = /^[\w.-]+\/[\w.-]+$/;

// A folder inside the repository: relative, with no `..`. "" is the top.
const FOLDER = /^(?:[\w.-]+\/)*[\w.-]+$/;
const insideRepo = (root: string) =>
  root === "" || (FOLDER.test(root) && !root.split("/").includes(".."));

const refuse = (status: number, message: string) => new Response(message, { status });

// POST /projects {repo, root?, config?} -> {ok, id, url}
//
// Registers the repo and folder for the signed-in login. A project holds the
// lienzo.json a repo has no file for; one the repo commits wins at the commit.
// A second call for the same repo and folder replaces the config and answers
// with the same id.
export async function createProject(
  env: AccountEnv,
  login: string,
  request: Request,
  now = Date.now(),
): Promise<Response> {
  const body = (await request.json().catch(() => undefined)) as
    | { repo?: unknown; root?: unknown; config?: unknown }
    | undefined;
  const repo = typeof body?.repo === "string" && REPO.test(body.repo) ? body.repo : undefined;
  const root = body?.root === undefined ? "" : body.root;
  if (!repo || typeof root !== "string" || !insideRepo(root)) {
    return refuse(400, "repo is OWNER/NAME, root is a folder inside it");
  }

  let config;
  try {
    config = parseConfig(JSON.stringify(body?.config ?? {}));
  } catch (error) {
    return refuse(400, (error as Error).message);
  }

  if (!(await canRead(env, login, repo))) {
    return refuse(403, `the Lienzo App is not installed on ${repo}, or ${login} cannot read it`);
  }

  const id = await saveProject(env.DB, { owner: login, repo, root, config }, now);

  return Response.json({ ok: true, id, url: `${new URL(request.url).origin}/project/${id}` });
}

export async function listProjects(env: AccountEnv, login: string): Promise<Response> {
  return Response.json(await projectsOf(env.DB, login));
}

// A project is its owner's alone. Another login gets the same answer as for an
// id that does not exist.
export async function showProject(env: AccountEnv, login: string, id: string): Promise<Response> {
  const project = await findProject(env.DB, id);

  return project && project.owner === login
    ? Response.json(project)
    : refuse(404, "no such project");
}
