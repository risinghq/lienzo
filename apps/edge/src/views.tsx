import type { Child, FC } from "hono/jsx";
import { css, Style } from "hono/css";
import { HtmlEscapedCallbackPhase, resolveCallback } from "hono/utils/html";
import type { Config } from "@risinghq/lienzo/config";
import { SESSION_MAX_HOURS, type Open } from "./hours.ts";
import { propose } from "./propose.ts";
import { shareMenu } from "./share-menu.ts";
import { color, FONT_FACE, MARK } from "./tokens.ts";

export const INSTALL_URL = "https://github.com/apps/lienzo-rising/installations/new";

export const label = (repo: string, root: string) => (root ? `${repo}/${root}` : repo);

const page = css`
  background: ${color.canvas};
  color: ${color.ink};
  color-scheme: light dark;
  font:
    15px/1.5 Geist,
    system-ui,
    sans-serif;
  margin: 1.5rem auto 3rem;
  max-width: 44rem;
  padding: 0 1.5rem;
`;

const brand = css`
  align-items: center;
  color: ${color.inkStrong};
  display: inline-flex;
  font-size: 1.1rem;
  font-weight: 600;
  gap: 0.5rem;
  letter-spacing: -0.02em;
  margin-bottom: 2rem;
  text-decoration: none;
`;

const frame = css`
  background: ${color.canvas};
  color: ${color.ink};
  color-scheme: light dark;
  display: flex;
  flex-direction: column;
  font:
    15px/1.5 Geist,
    system-ui,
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
  border: 1px solid ${color.accent};
  border-radius: 5px;
  color: ${color.accentInk};
  cursor: pointer;
  font: inherit;
  font-weight: 600;
  padding: 0.4rem 0.9rem;
  text-decoration: none;
  white-space: nowrap;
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

const quiet = css`
  background: ${color.surface};
  border: 1px solid ${color.lineStrong};
  border-radius: 5px;
  color: ${color.inkStrong};
  cursor: pointer;
  font: inherit;
  padding: 0.4rem 0.9rem;
`;

const menu = css`
  background: ${color.surface};
  border: 1px solid ${color.lineStrong};
  border-radius: 8px;
  color: ${color.ink};
  inset: 3.5rem 1rem auto auto;
  margin: 0;
  max-width: calc(100vw - 2rem);
  padding: 0.5rem;
  width: 19rem;
`;

const choice = css`
  background: none;
  border: 0;
  border-radius: 5px;
  color: ${color.inkStrong};
  cursor: pointer;
  display: block;
  font: inherit;
  padding: 0.5rem 0.6rem;
  text-align: start;
  width: 100%;

  &:hover {
    background: ${color.line};
  }
`;

const ends = css`
  border-top: 1px solid ${color.line};
  margin-top: 0.5rem;
  padding-top: 0.5rem;
`;

const report = css`
  color: ${color.inkMuted};
  margin: 0;
  padding: 0 0.6rem;

  &:not(:empty) {
    padding-block: 0.5rem;
  }
`;

const pushed = css`
  margin-inline-start: auto;
`;

const embed = css`
  border: 0;
  flex: 1;
`;

const Mark: FC<{ size: number }> = ({ size }) => (
  <img src={MARK} alt="" width={size} height={size} />
);

// The canvas of a session names lienzo itself, so its page does not.
const Layout: FC<{ session: boolean; children?: Child }> = ({ session, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width" />
      <title>lienzo</title>
      <link rel="icon" type="image/svg+xml" href={MARK} />
      <style dangerouslySetInnerHTML={{ __html: FONT_FACE }} />
      <Style />
    </head>
    <body class={session ? frame : page}>
      {session ? null : (
        <a class={brand} href="/app" target="_top">
          <Mark size={20} />
          lienzo
        </a>
      )}
      {children}
    </body>
  </html>
);

export const render = async (view: Child, status = 200, session = false) => {
  const tree = await (<Layout session={session}>{view}</Layout>).toString();
  const document = await resolveCallback(tree, HtmlEscapedCallbackPhase.Stringify, false, {});

  return new Response(`<!doctype html>${document}`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
};

export const Notice: FC<{ text: string }> = ({ text }) => <p>{text}</p>;

// The session page shows a host inside a frame, so the link leaves the frame.
const Ended: FC<{ projects: string }> = ({ projects }) => (
  <>
    <h1 class={heading}>This session has ended</h1>
    <p>
      A session stops after 30 minutes without use, after {SESSION_MAX_HOURS} hours, or when lienzo
      is updated. Changes that were not proposed are gone.
    </p>
    <p>
      <a class={link} href={projects} target="_top">
        Open the project again
      </a>
    </p>
    <p class={muted}>If someone sent you this link, ask them for a new one.</p>
  </>
);

export const endedPage = (projects: string) => render(<Ended projects={projects} />, 410);

// A login has one session open at a time. `at` is the ref it asked to open.
export const Busy: FC<{ open: Open; project: string; at?: string }> = ({ open, project, at }) => (
  <>
    <h1 class={heading}>You already have a session open</h1>
    <p>
      You can have one open at a time, and {open.label} is still running. If you end it, the changes
      you did not propose are lost.
    </p>
    <form class={row} method="post" action={`/project/${project}/open`}>
      {open.base === null ? null : (
        <a class={action} href={`/session/${open.id}`}>
          Go back to it
        </a>
      )}
      <input type="hidden" name="ref" value={at ?? ""} />
      <input type="hidden" name="end" value={open.id} />
      <button class={quiet}>End it and open this project</button>
    </form>
  </>
);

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

export const ProjectView: FC<{ id: string; repo: string; root: string; config: Config }> = ({
  id,
  repo,
  root,
  config,
}) => (
  <>
    <h1 class={heading}>{label(repo, root)}</h1>
    <form class={row} method="post" action={`/project/${id}/open`}>
      <input
        class={field}
        name="ref"
        placeholder="branch or commit (default branch)"
        aria-label="Branch or commit"
        pattern="[\w./\-]+"
      />
      <button class={action}>Open canvas</button>
    </form>
    <h2 class={subheading}>Frames</h2>
    <ul class={list}>
      {config.frames.map((shown) => (
        <li class={item}>
          {shown.path} <span class={muted}>{`${shown.width}×${shown.height}`}</span>
        </li>
      ))}
    </ul>
    <p class={muted}>
      Builds with <code>{config.build}</code> into <code>{config.output}</code>.
    </p>
    <details>
      <summary class={muted}>Config</summary>
      <pre class={code}>{JSON.stringify(config, null, 2)}</pre>
    </details>
  </>
);

const PROPOSE = `(${propose})(document.getElementById("propose"), document.getElementById("said"), prompt, fetch, () => document.createElement("a"))`;

const SHARE = `(${shareMenu})(document.getElementById("share"), document.getElementById("shared"), fetch, (text) => navigator.clipboard.writeText(text), prompt, confirm, () => location.reload())`;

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
      <span class={muted} id="said" role="status">
        Unproposed changes are lost when the session stops.
      </span>
      <div class={pushed}>
        <button class={quiet} popovertarget="share">
          Share
        </button>
      </div>
    </header>
    <div class={menu} id="share" popover="auto" data-id={id} aria-label="Share" role="group">
      <button class={choice} data-role="viewer">
        Copy view link
      </button>
      <button class={choice} data-role="editor">
        Copy edit link
      </button>
      <button class={choice} data-role="agent">
        Copy command for Claude Code
      </button>
      <p class={report} id="shared" role="status" />
      <div class={ends}>
        <button class={choice} data-revoke="">
          Revoke all links
        </button>
      </div>
    </div>
    <iframe class={embed} src={frame} />
    <script dangerouslySetInnerHTML={{ __html: PROPOSE }} />
    <script dangerouslySetInnerHTML={{ __html: SHARE }} />
  </>
);
