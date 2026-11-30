import type { AccountEnv } from "./accounts.ts";
import { projectsOf } from "./db.ts";
import { login } from "./pages.tsx";
import { registerProject } from "./projects.ts";
import { Dashboard, render } from "./views.tsx";

async function show(env: AccountEnv, author: string, status = 200, notice?: string) {
  const projects = await projectsOf(env.DB, author);

  return render(<Dashboard login={author} projects={projects} notice={notice} />, status);
}

// GET /app: the signed-in person's projects, and the form that adds one.
export async function dashboard(
  env: AccountEnv,
  author: string | undefined,
  request: Request,
): Promise<Response> {
  return author ? show(env, author) : login(request);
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
  if (!made.ok) return show(env, author, made.status, made.reason);

  return Response.redirect(new URL(`/project/${made.id}`, request.url).toString(), 303);
}
