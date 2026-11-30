import type { AccountEnv } from "./accounts.ts";
import { projectsOf } from "./db.ts";
import { escape, html, login } from "./pages.ts";
import { registerProject } from "./projects.ts";

const INSTALL_URL = "https://github.com/apps/lienzo/installations/new";

const label = (repo: string, root: string) => (root ? `${repo}/${root}` : repo);

// GET /app: the signed-in person's projects, and the form that adds one.
export async function dashboard(
  env: AccountEnv,
  author: string | undefined,
  request: Request,
  notice?: string,
): Promise<Response> {
  if (!author) return login(request);

  const projects = await projectsOf(env.DB, author);
  const rows = projects
    .map(
      (project) =>
        `<li><a href="/project/${escape(project.id)}">${escape(label(project.repo, project.root))}</a></li>`,
    )
    .join("");

  return html(`<h1>Projects</h1>
<p class="muted">Signed in as @${escape(author)}.</p>
${notice ? `<p>${escape(notice)}</p>` : ""}
${projects.length > 0 ? `<ul class="list">${rows}</ul>` : `<p class="muted">No projects yet.</p>`}
<h2>Import a repository</h2>
<form class="row" method="post" action="/app/import">
<input name="repo" placeholder="owner/name" pattern="[\\w.\\-]+/[\\w.\\-]+" required>
<input name="root" placeholder="folder (optional)" pattern="([\\w.\\-]+/)*[\\w.\\-]+">
<button>Import</button>
</form>
<p class="muted">Lienzo reads a repository only where its GitHub App is installed. <a href="${INSTALL_URL}">Install the App</a> first if the import is refused.</p>`);
}

// POST /app/import: registers the repo and folder, then opens the project.
export async function importRepository(
  env: AccountEnv,
  author: string | undefined,
  request: Request,
): Promise<Response> {
  if (!author) return login(request);

  const form = await request.formData().catch(() => undefined);
  const field = (name: string) => {
    const value = form?.get(name);

    return typeof value === "string" ? value.trim() : undefined;
  };
  const made = await registerProject(env, author, field("repo"), field("root") ?? "", undefined);
  if (!made.ok) {
    const page = await dashboard(env, author, request, made.reason);

    return new Response(page.body, { status: made.status, headers: page.headers });
  }

  return Response.redirect(new URL(`/project/${made.id}`, request.url).toString(), 303);
}
