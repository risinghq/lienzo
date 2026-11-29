import { canRead, type AccountEnv } from "./accounts.ts";
import { findProject, sessionById } from "./db.ts";
import { grantUrl } from "./hosts.ts";
import { readToken } from "./github.ts";
import { startSession, type SessionEnv } from "./sessions.ts";

const REF = /^[\w./-]+$/;
const FULL = /^[0-9a-f]{40}$/;
const CANVAS = /^\/[\w./-]*$/;
const SESSION = /^[0-9a-f]{32}$/;

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const html = (body: string, status = 200) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{font:16px system-ui;margin:2rem auto;max-width:42rem;padding:0 1rem}pre{background:#f4f4f4;padding:1rem;overflow:auto}</style>${body}`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } },
  );

const login = (request: Request) => {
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
  if (!project || project.owner !== author) return html("<p>No such project.</p>", 404);

  return html(`<h1>${escape(project.repo)}${project.root ? `/${escape(project.root)}` : ""}</h1>
<form method="post" action="/project/${escape(project.id)}/open">
<label>Branch or commit <input name="ref" placeholder="default branch" pattern="[\\w./\\-]+"></label>
<button>Open</button>
</form>
<h2>Config</h2><pre>${escape(JSON.stringify(project.config, null, 2))}</pre>`);
}

// POST /project/<id>/open: starts a session of the project at a ref, and sends
// the owner to its page.
export async function openProject(
  env: AccountEnv & SessionEnv,
  author: string | undefined,
  request: Request,
  id: string,
): Promise<Response> {
  if (!author) return login(request);
  const project = await findProject(env.DB, id);
  if (!project || project.owner !== author) return html("<p>No such project.</p>", 404);
  if (!(await canRead(env, author, project.repo))) {
    return html(`<p>${escape(author)} cannot read ${escape(project.repo)}.</p>`, 403);
  }

  const form = await request.formData().catch(() => undefined);
  const given = form?.get("ref");
  const resolved = await resolveRef(
    env,
    project.repo,
    typeof given === "string" ? given : undefined,
  );
  if (typeof resolved === "string") return html(`<p>${escape(resolved)}</p>`, 422);

  const started = await startSession(
    env,
    new URL(request.url).hostname,
    project.repo,
    resolved.sha,
    author,
    {
      root: project.root,
      config: project.config,
    },
  );
  if (!started.ok) return html(`<p>${escape(started.reason)}</p>`, started.status);

  const to = new URL(`/session/${started.id}`, request.url);
  to.searchParams.set("canvas", started.canvas);
  to.searchParams.set("base", resolved.base);

  return Response.redirect(to.toString(), 303);
}

// GET /session/<id>?canvas=&base=: the signed-in shell around a session's own
// host, for the session's owner. The frame opens the host through a
// short-lived grant link; the shell adds the proposal button, which acts as the
// signed-in login.
export async function sessionPage(
  env: AccountEnv,
  author: string | undefined,
  request: Request,
  id: string,
): Promise<Response> {
  if (!author) return login(request);
  if (!SESSION.test(id)) return html("<p>Not a session.</p>", 400);

  const { searchParams, hostname } = new URL(request.url);
  const canvas = searchParams.get("canvas") ?? "/";
  const base = searchParams.get("base") ?? "";
  if (!CANVAS.test(canvas) || !REF.test(base)) return html("<p>Bad canvas or base.</p>", 400);

  const session = await sessionById(env.DB, id);
  if (!session || session.owner !== author) return html("<p>No such session.</p>", 404);
  if (!env.SESSION_SECRET) return html("<p>No login.</p>", 501);

  const frame = await grantUrl(
    env.SESSION_SECRET,
    session,
    "editor",
    hostname.split(".").slice(1).join("."),
    canvas,
  );

  return html(`<style>body{margin:0;max-width:none;padding:0;display:flex;flex-direction:column;height:100vh}
header{padding:.5rem 1rem;display:flex;gap:1rem;align-items:center}iframe{flex:1;border:0}</style>
<header><span>@${escape(author)}</span><button id="propose" data-id="${id}" data-base="${escape(base)}">Propose changes</button><span id="said"></span></header>
<iframe src="${escape(frame)}"></iframe>
<script>
const button = document.getElementById("propose");
const said = document.getElementById("said");
button.onclick = async () => {
  const title = prompt("Title of the pull request");
  if (!title) return;
  const { id, base } = button.dataset;
  const response = await fetch("/sessions/" + id + "/proposal", {
    method: "POST",
    body: JSON.stringify({ base, branch: "lienzo/" + id.slice(0, 8), title }),
  });
  const result = response.ok ? await response.json() : undefined;
  said.textContent = "";
  if (result) {
    const link = document.createElement("a");
    link.href = result.url;
    link.textContent = "Pull request opened";
    said.append(link);
  } else {
    said.textContent = await response.text();
  }
};
</script>`);
}
