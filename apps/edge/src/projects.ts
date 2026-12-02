import { parseConfig } from "@risinghq/lienzo/config";
import { canRead, type AccountEnv } from "./accounts.ts";
import { findProject, projectsOf, saveProject } from "./db.ts";
import { inspect } from "./inspect.ts";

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
  const made = await registerProject(env, login, body?.repo, body?.root, body?.config, now);
  if (!made.ok) return refuse(made.status, made.reason);

  return Response.json({
    ok: true,
    id: made.id,
    url: `${new URL(request.url).origin}/project/${made.id}`,
  });
}

export type Registered = { ok: true; id: string } | { ok: false; status: number; reason: string };

// The one place a project is validated and saved, for the JSON route and the
// dashboard's form alike.
export async function registerProject(
  env: AccountEnv,
  login: string,
  repoInput: unknown,
  rootInput: unknown,
  configInput: unknown,
  now = Date.now(),
  detectStack = false,
): Promise<Registered> {
  const repo = typeof repoInput === "string" && REPO.test(repoInput) ? repoInput : undefined;
  const asked = rootInput === undefined ? "" : rootInput;
  if (!repo || typeof asked !== "string" || !insideRepo(asked)) {
    return { ok: false, status: 400, reason: "repo is OWNER/NAME, root is a folder inside it" };
  }

  let config;
  try {
    config = parseConfig(JSON.stringify(configInput ?? {}));
  } catch (error) {
    return { ok: false, status: 400, reason: (error as Error).message };
  }

  if (!(await canRead(env, login, repo))) {
    return {
      ok: false,
      status: 403,
      reason: `the Lienzo App is not installed on ${repo}, or ${login} cannot read it`,
    };
  }

  let root = asked;
  if (detectStack && configInput === undefined && env.GITHUB_APP_ID && env.GITHUB_APP_KEY) {
    const found = await inspect({ id: env.GITHUB_APP_ID, key: env.GITHUB_APP_KEY }, repo, root);
    if (found.detected) {
      root = found.root;
      config = parseConfig(JSON.stringify(found.detected.config));
    }
  }

  return { ok: true, id: await saveProject(env.DB, { owner: login, repo, root, config }, now) };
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
