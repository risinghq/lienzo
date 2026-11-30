import type { Child, FC } from "hono/jsx";
import { css, Style } from "hono/css";
import { HtmlEscapedCallbackPhase, resolveCallback } from "hono/utils/html";
import { color } from "./tokens.ts";

export const INSTALL_URL = "https://github.com/apps/lienzo/installations/new";

export const label = (repo: string, root: string) => (root ? `${repo}/${root}` : repo);

const page = css`
  background: ${color.canvas};
  color: ${color.ink};
  color-scheme: dark;
  font:
    15px/1.5 Inter,
    -apple-system,
    "Segoe UI",
    sans-serif;
  margin: 3rem auto;
  max-width: 44rem;
  padding: 0 1.5rem;
`;

const frame = css`
  background: ${color.canvas};
  color: ${color.ink};
  color-scheme: dark;
  display: flex;
  flex-direction: column;
  font:
    15px/1.5 Inter,
    -apple-system,
    "Segoe UI",
    sans-serif;
  height: 100vh;
  margin: 0;
`;

const heading = css`
  color: ${color.inkStrong};
  font-size: 1.5rem;
  font-weight: 600;
  letter-spacing: -0.01em;
`;

const subheading = css`
  color: ${color.inkStrong};
  font-size: 1.1rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  margin-top: 2.5rem;
`;

const muted = css`
  color: ${color.inkMuted};
`;

const link = css`
  color: ${color.accent};
`;

const field = css`
  background: ${color.surface};
  border: 1px solid ${color.lineStrong};
  border-radius: 5px;
  color: inherit;
  font: inherit;
  padding: 0.4rem 0.6rem;
`;

const action = css`
  background: ${color.accent};
  border: 0;
  border-radius: 5px;
  color: ${color.accentInk};
  cursor: pointer;
  font: inherit;
  font-weight: 600;
  padding: 0.4rem 0.9rem;
`;

const code = css`
  background: ${color.surface};
  border: 1px solid ${color.lineStrong};
  border-radius: 8px;
  overflow: auto;
  padding: 1rem;
`;

const list = css`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const item = css`
  border-bottom: 1px solid ${color.line};
  padding: 0.7rem 0;
`;

const row = css`
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
`;

const bar = css`
  align-items: center;
  display: flex;
  gap: 1rem;
  padding: 0.5rem 1rem;
`;

const embed = css`
  border: 0;
  flex: 1;
`;

const Layout: FC<{ body: string | Promise<string>; children?: Child }> = ({ body, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width" />
      <title>lienzo</title>
      <Style />
    </head>
    <body class={body}>{children}</body>
  </html>
);

export const render = async (view: Child, status = 200, shell = false) => {
  const tree = await (<Layout body={shell ? frame : page}>{view}</Layout>).toString();
  const document = await resolveCallback(tree, HtmlEscapedCallbackPhase.Stringify, false, {});

  return new Response(`<!doctype html>${document}`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
};

export const Notice: FC<{ text: string }> = ({ text }) => <p>{text}</p>;

type Listed = { id: string; repo: string; root: string };

export const Dashboard: FC<{
  login: string;
  projects: Listed[];
  repos: string[];
  notice?: string;
}> = ({ login, projects, repos, notice }) => (
  <>
    <h1 class={heading}>Projects</h1>
    <p class={muted}>Signed in as @{login}.</p>
    {notice ? <p>{notice}</p> : null}
    {projects.length > 0 ? (
      <ul class={list}>
        {projects.map((project) => (
          <li class={item}>
            <a class={link} href={`/project/${project.id}`}>
              {label(project.repo, project.root)}
            </a>
          </li>
        ))}
      </ul>
    ) : (
      <p class={muted}>No projects yet.</p>
    )}
    <h2 class={subheading}>Import a repository</h2>
    <form class={row} method="post" action="/app/import">
      <input
        class={field}
        name="repo"
        placeholder="owner/name"
        pattern="[\w.\-]+/[\w.\-]+"
        list="repos"
        required
      />
      <datalist id="repos">
        {repos.map((repo) => (
          <option value={repo} />
        ))}
      </datalist>
      <input
        class={field}
        name="root"
        placeholder="folder (optional)"
        pattern="([\w.\-]+/)*[\w.\-]+"
      />
      <button class={action}>Import</button>
    </form>
    <p class={muted}>
      Lienzo reads a repository only where its GitHub App is installed.{" "}
      <a class={link} href={INSTALL_URL}>
        Install the App
      </a>{" "}
      first if the import is refused.
    </p>
  </>
);

export const ProjectView: FC<{ id: string; repo: string; root: string; config: unknown }> = ({
  id,
  repo,
  root,
  config,
}) => (
  <>
    <h1 class={heading}>{label(repo, root)}</h1>
    <form method="post" action={`/project/${id}/open`}>
      <label>
        Branch or commit{" "}
        <input class={field} name="ref" placeholder="default branch" pattern="[\w./\-]+" />
      </label>{" "}
      <button class={action}>Open</button>
    </form>
    <h2 class={subheading}>Config</h2>
    <pre class={code}>{JSON.stringify(config, null, 2)}</pre>
  </>
);

const PROPOSE = `const button = document.getElementById("propose");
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
};`;

export const SessionShell: FC<{ id: string; login: string; base: string; frame: string }> = ({
  id,
  login,
  base,
  frame,
}) => (
  <>
    <header class={bar}>
      <span>@{login}</span>
      <button class={action} id="propose" data-id={id} data-base={base}>
        Propose changes
      </button>
      <span id="said" />
    </header>
    <iframe class={embed} src={frame} />
    <script dangerouslySetInnerHTML={{ __html: PROPOSE }} />
  </>
);
