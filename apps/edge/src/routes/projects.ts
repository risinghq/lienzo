import { parseConfig, type Config } from "@risinghq/lienzo/config";
import { canRead, type AccountEnv } from "../people/accounts.ts";
import { addProject, findProject, projectsOf, saveProject, type Project } from "../records/db.ts";
import { credentialsOf, REPO } from "../github/github.ts";
import { appsIn, settingsFor, treeOf } from "../github/inspect.ts";
import { refuse } from "../lib/refuse.ts";

// A folder inside the repository: relative, with no `..`. "" is the top.
const FOLDER = /^(?:[\w.-]+\/)*[\w.-]+$/;
const insideRepo = (root: string) =>
  root === "" || (FOLDER.test(root) && !root.split("/").includes(".."));

type Refused = { ok: false; status: number; reason: string };

type Place = { repo: string; root: string };

// The repo and folder a request names, when `login` may read them.
async function placeOf(
  env: AccountEnv,
  login: string,
  repo: unknown,
  root: unknown = "",
): Promise<Place | Refused> {
  const isPlace =
    typeof repo === "string" && REPO.test(repo) && typeof root === "string" && insideRepo(root);
  if (!isPlace) {
    return { ok: false, status: 400, reason: "repo is OWNER/NAME, root is a folder inside it" };
  }
  if (!(await canRead(env, login, repo))) {
    return {
      ok: false,
      status: 403,
      reason: `the Lienzo App is not installed on ${repo}, or ${login} cannot read it`,
    };
  }

  return { repo, root };
}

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

  let config: Config;
  try {
    config = parseConfig(JSON.stringify(body?.config ?? {}));
  } catch (error) {
    return refuse(400, (error as Error).message);
  }

  const place = await placeOf(env, login, body?.repo, body?.root);
  if ("ok" in place) return refuse(place.status, place.reason);

  const id = await saveProject(env.DB, { owner: login, ...place, config }, now);

  return Response.json({ ok: true, id, url: `${new URL(request.url).origin}/project/${id}` });
}

// `apps` are the folders to choose from, when the repository holds several.
export type Imported = { ok: true; id: string } | { ok: true; apps: string[] } | Refused;

// Adds the project of a repository's app, with the settings its stack starts
// with. A project the login already has stays as it is. No `root` means the
// repository's one app.
export async function importProject(
  env: AccountEnv,
  login: string,
  repo: unknown,
  root: string | undefined,
  now = Date.now(),
): Promise<Imported> {
  const place = await placeOf(env, login, repo, root);
  if ("ok" in place) return place;

  const tree = await treeOf(credentialsOf(env)!, place.repo);
  const apps = !tree ? [] : root === undefined ? await appsIn(tree) : [root];
  if (apps.length > 1) return { ok: true, apps };

  const [app] = apps;
  const config = tree && app !== undefined ? await settingsFor(tree, app) : undefined;
  if (app === undefined || !config) {
    const where = root ? `${place.repo}/${root}` : place.repo;

    return {
      ok: false,
      status: 422,
      reason: `No app was found in ${where}. Lienzo opens Vite, Next.js, Astro, Nuxt and SvelteKit projects.`,
    };
  }

  const project = { owner: login, repo: place.repo, root: app, config };

  return { ok: true, id: await addProject(env.DB, project, now) };
}

export async function listProjects(env: AccountEnv, login: string): Promise<Response> {
  return Response.json(await projectsOf(env.DB, login));
}

// A project is its owner's alone. Another login gets the same answer as for an
// id that does not exist.
export async function ownProject(
  env: AccountEnv,
  login: string,
  id: string,
): Promise<Project | undefined> {
  const project = await findProject(env.DB, id);

  return project?.owner === login ? project : undefined;
}

export async function showProject(env: AccountEnv, login: string, id: string): Promise<Response> {
  const project = await ownProject(env, login, id);

  return project ? Response.json(project) : refuse(404, "no such project");
}
