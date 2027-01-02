import type { Child, FC } from "hono/jsx";
import type { Project } from "../records/db.ts";
import { SESSION_MAX_HOURS, type Open } from "../records/hours.ts";
import { primary, quiet } from "./button.css.ts";
import * as styles from "./opening.css.ts";
import { Icon } from "./icons.tsx";
import { showPage, type Crumb } from "./page.tsx";
import { title as titled } from "./page.css.ts";
import { nameOf, PROJECTS } from "./projects.tsx";
import { startCanvas } from "./scripts.ts";

// The pages around a session that is not on the screen: one that starts, that
// did not, that is over, or that is in the way of another.

const crumbsOf = (project: Project | undefined): Crumb[] =>
  project ? [PROJECTS, { name: nameOf(project.repo), to: `/project/${project.id}` }] : [PROJECTS];

const homeOf = (project: Project | undefined) => (project ? `/project/${project.id}` : "/app");

type Card = {
  title: string;
  login?: string;
  project?: Project;
  site?: string;
  children?: Child;
};

export const showCard = ({ title, login, project, site, children }: Card, status = 200) =>
  showPage(
    {
      title,
      login,
      site,
      crumbs: login ? crumbsOf(project) : [],
      children: (
        <div class={styles.card}>
          <h1 class={titled}>{title}</h1>
          {children}
        </div>
      ),
    },
    status,
  );

export const showNotice = (title: string, status: number, login?: string, project?: Project) =>
  showCard(
    {
      title,
      login,
      project,
      children: (
        <div class={styles.actions}>
          <a class={quiet} href={homeOf(project)}>
            {project ? "Back to the project" : "Open your projects"}
          </a>
        </div>
      ),
    },
    status,
  );

type Session = { id: string; base: string; login: string; project: Project };

// What the container says it is doing, in order. Before the first, it is not up.
export const STEPS = ["clone", "install", "serve"] as const;

const Steps: FC<{ project: Project }> = ({ project }) => {
  const said = {
    machine: "Get a machine",
    clone: `Clone ${project.repo}`,
    install: "Install its packages",
    serve: `Run its ${project.config.dev} script`,
  };

  return (
    <ol class={styles.steps}>
      {(["machine", ...STEPS] as const).map((step, index) => (
        <li class={styles.step} data-step={step} aria-current={index === 0 ? "step" : undefined}>
          <Icon name="check" />
          {said[step]}
        </li>
      ))}
    </ol>
  );
};

export const showStarting = ({ id, base, login, project }: Session) => {
  const start = `(${startCanvas})("/session/${id}", document.getElementById("said"), document.querySelectorAll("[data-step]"), fetch, () => location.reload(), (ms) => new Promise((resolve) => setTimeout(resolve, ms)))`;

  return showCard({
    title: `Opening ${base}`,
    login,
    project,
    children: (
      <>
        <p class={styles.text} id="said" role="status">
          The canvas opens here when the project runs.
        </p>
        <Steps project={project} />
        <form method="post" action={`/session/${id}/end`}>
          <button class={quiet}>Cancel</button>
        </form>
        <script dangerouslySetInnerHTML={{ __html: start }} />
      </>
    ),
  });
};

type Failed = {
  reason: string;
  base: string;
  login: string;
  project: Project | undefined;

  // Whether it opened with changes an earlier session left, which may be why.
  hasDraft: boolean;
};

export const showFailed = ({ reason, base, login, project, hasDraft }: Failed) =>
  showCard({
    title: `${base} did not open`,
    login,
    project,
    children: (
      <>
        <pre class={styles.reason}>{reason}</pre>
        {project ? (
          <form class={styles.actions} method="post" action={`/project/${project.id}/open`}>
            <button class={primary} name="branch" value={base}>
              Try again
            </button>
            <a class={quiet} href={`/project/${project.id}/settings`}>
              Settings
            </a>
          </form>
        ) : null}
        {project && hasDraft ? (
          <form method="post" action={`/project/${project.id}/open`}>
            <p class={styles.text}>
              It opened with the changes you did not propose, and one of them may stop it.
            </p>
            <input type="hidden" name="fresh" value="1" />
            <button class={quiet} name="branch" value={base}>
              Discard the changes and open
            </button>
          </form>
        ) : null}
      </>
    ),
  });

type Ended = {
  login?: string;
  project?: Project;

  // The branch the session was of.
  base?: string;

  // The site's address, for the page a session's own host shows in the frame.
  site?: string;
};

export const showEnded = ({ login, project, base, site }: Ended) =>
  showCard(
    {
      title: "This session has ended",
      login,
      project,
      site,
      children: (
        <>
          <p class={styles.text}>
            A session stops after 10 minutes without use, after {SESSION_MAX_HOURS} hours, or when
            lienzo is updated. Changes you did not propose stay in the project for 30 days, and open
            with the branch.
          </p>
          {login ? null : (
            <p class={styles.text}>If someone sent you this link, ask them for a new one.</p>
          )}
          {project && base ? (
            <form class={styles.actions} method="post" action={`/project/${project.id}/open`}>
              <button class={primary} name="branch" value={base}>
                Open {base} again
              </button>
              <a class={quiet} href={homeOf(project)}>
                Back to the project
              </a>
            </form>
          ) : (
            <div class={styles.actions}>
              <a class={primary} href={`${site ?? ""}${homeOf(project)}`} target="_top">
                {project ? "Back to the project" : "Open your projects"}
              </a>
            </div>
          )}
        </>
      ),
    },
    410,
  );

// A session's label is its repository's name and a random ending.
const whatRuns = ({ label, base }: Open) => {
  const name = label.replace(/-[^-]+$/, "");

  return base === null ? name : `${name} on ${base}`;
};

type Busy = { open: Open; branch: string; login: string; project: Project };

// A login has one session open at a time.
export const showBusy = ({ open, branch, login, project }: Busy) =>
  showCard(
    {
      title: "You have another session open",
      login,
      project,
      children: (
        <>
          <p class={styles.text}>
            {whatRuns(open)} is still running, and you can have one at a time. If you end it, the
            changes you did not propose{" "}
            {open.project === null ? "are lost" : "stay in its project for 30 days"}.
          </p>
          <form class={styles.actions} method="post" action={`/project/${project.id}/open`}>
            {open.base === null ? null : (
              <a class={primary} href={`/session/${open.id}`}>
                Return to it
              </a>
            )}
            <input type="hidden" name="end" value={open.id} />
            <button class={quiet} name="branch" value={branch}>
              End it and open {branch}
            </button>
          </form>
        </>
      ),
    },
    409,
  );
