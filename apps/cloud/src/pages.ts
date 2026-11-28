import type { Config } from "lienzo/config";
import type { Repo, User } from "./github.ts";
import type { Session, Spec } from "./sessions.ts";

// The cloud's pages. Designers read them, so they are in Spanish, like the
// canvas.

function escape(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
}

function page(title: string, body: string, refresh = false): Response {
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${refresh ? '<meta http-equiv="refresh" content="3">' : ""}
<title>${escape(title)}</title>
<style>
body { font: 16px/1.5 system-ui, sans-serif; max-width: 44rem; margin: 3rem auto; padding: 0 1rem; }
form.inline { display: inline; }
label { display: block; margin-top: 0.75rem; }
input, select { font: inherit; width: 100%; }
input[type="checkbox"] { width: auto; }
li { margin: 0.5rem 0; }
pre { white-space: pre-wrap; background: #f4f4f4; padding: 0.5rem; }
</style>
</head>
<body>
${body}
</body>
</html>`;

  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

export function loginPage(): Response {
  return page(
    "lienzo",
    `<h1>lienzo</h1>
<p>Edita las páginas reales de un repositorio y propón los cambios como una pull request.</p>
<p><a href="/_cloud/login">Entrar con GitHub</a></p>`,
  );
}

const STATES = { starting: "Iniciando", ready: "Lista", failed: "Falló" };

function sessionItem(session: Session): string {
  const where = escape(
    `${session.repo} ${session.branch}${session.folder ? ` /${session.folder}` : ""}`,
  );
  const open = session.state === "ready" ? ` <a href="/_cloud/open/${session.id}">Abrir</a>` : "";
  const reason = session.reason ? `<pre>${escape(session.reason)}</pre>` : "";
  const stop = `<form class="inline" method="post" action="/_cloud/sessions/${session.id}/stop"><button>Cerrar</button></form>`;

  return `<li>${where}: ${STATES[session.state]}${open} ${stop}${reason}</li>`;
}

export function homePage(
  user: User,
  repos: Repo[],
  sessions: Session[],
  problem?: string,
): Response {
  const options = repos
    .map((repo) => `<option value="${escape(repo.name)}">${escape(repo.name)}</option>`)
    .join("");
  const list = sessions.length
    ? `<ul>${sessions.map(sessionItem).join("")}</ul>`
    : "<p>No tienes sesiones abiertas.</p>";
  const form = repos.length
    ? `<form method="post" action="/_cloud/sessions">
<label>Repositorio <select name="repo">${options}</select></label>
<label>Rama <input name="branch" placeholder="la rama principal"></label>
<label>Carpeta del proyecto <input name="folder" placeholder="sites/linear, o vacío para la raíz"></label>
<label><input type="checkbox" name="change"> Cambiar los valores del proyecto</label>
<p><button>Abrir sesión</button></p>
</form>`
    : "<p>La app de lienzo no está instalada en ningún repositorio donde puedas escribir.</p>";

  return page(
    "lienzo",
    `<p>${escape(user.login)} · <a href="/_cloud/logout">Salir</a></p>
<h1>Sesiones</h1>
${problem ? `<p role="alert">${escape(problem)}</p>` : ""}
${list}
<h2>Nueva sesión</h2>
${form}`,
    sessions.some((session) => session.state === "starting"),
  );
}

// Asks for the env values a project's lienzo.json names. A value never comes
// back to the page: a stored one shows as kept, and an empty field keeps it.
export function envPage(
  spec: Pick<Spec, "repo" | "branch" | "folder">,
  env: Config["env"],
  stored: Set<string>,
  problem?: string,
): Response {
  const where = escape(`${spec.repo} ${spec.branch}${spec.folder ? ` /${spec.folder}` : ""}`);
  const fields = Object.entries(env)
    .map(([name, needed]) => {
      const docs = needed.docs
        ? ` <a href="${escape(needed.docs)}" target="_blank" rel="noreferrer">Dónde conseguirlo</a>`
        : "";
      const kept = stored.has(name) ? ' placeholder="guardado; déjalo vacío para mantenerlo"' : "";

      return `<label><code>${escape(name)}</code>: ${escape(needed.description)}${docs}
<input type="password" name="env.${escape(name)}" autocomplete="off"${kept}></label>`;
    })
    .join("\n");
  const hidden = (["repo", "branch", "folder"] as const)
    .map((name) => `<input type="hidden" name="${name}" value="${escape(spec[name])}">`)
    .join("");

  return page(
    "lienzo",
    `<p><a href="/_cloud/">Volver</a></p>
<h1>Valores del proyecto</h1>
<p>${where} necesita estos valores para correr. lienzo los guarda cifrados y solo los pasa a las sesiones de este proyecto. Quien pueda hacer push al repositorio puede leerlos con el código que sube.</p>
${problem ? `<p role="alert">${escape(problem)}</p>` : ""}
<form method="post" action="/_cloud/sessions">
${hidden}<input type="hidden" name="asked" value="1">
${fields}
<p><button>Abrir sesión</button></p>
</form>`,
  );
}
