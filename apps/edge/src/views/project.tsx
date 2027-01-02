import type { FC } from "hono/jsx";
import type { Branch, Branches } from "../github/branches.ts";
import type { Project } from "../records/db.ts";
import type { Listed } from "../records/drafts.ts";
import type { Open } from "../records/hours.ts";
import type { Folder } from "../github/inspect.ts";
import { primary, quiet } from "./button.css.ts";
import { Confirm } from "./confirm.tsx";
import { Icon } from "./icons.tsx";
import { Head, showPage } from "./page.tsx";
import { section, wrong } from "./page.css.ts";
import * as styles from "./project.css.ts";
import { nameOf, PROJECTS } from "./projects.tsx";
import { ago, FilteredSheet, RowText } from "./rows.tsx";
import * as rows from "./rows.css.ts";

const placeOf = ({ repo, root }: Project) => (root ? `${repo} · ${root}` : repo);

// What was last done on a branch, and by whom.
const detailOf = ({ subject, author, committed }: Branch) =>
  [subject, author, ago(committed)].filter(Boolean).join(" · ");

const Running: FC<{ session: Open }> = ({ session }) => (
  <div class={rows.sheet}>
    <div class={styles.main}>
      <span class={rows.glyph}>
        <Icon name="branch" />
      </span>
      <RowText name={session.base ?? session.label}>
        <span class={rows.running}>Running</span>
      </RowText>
      <div class={styles.actions}>
        <button class={quiet} popovertarget="end">
          End session
        </button>
        <a class={primary} href={`/session/${session.id}`}>
          Return to canvas
        </a>
      </div>
    </div>
    <Confirm
      id="end"
      question="End this session?"
      yes="End session"
      no="Keep it running"
      action={`/session/${session.id}/end`}
    >
      The frames and the changes you did not propose stay in the project. The undo history is lost.
    </Confirm>
  </div>
);

const Main: FC<{ branch: Branch; open: string }> = ({ branch, open }) => (
  <form class={rows.sheet} method="post" action={open}>
    <div class={styles.main}>
      <span class={rows.glyph}>
        <Icon name="branch" />
      </span>
      <RowText name={branch.name} detail={detailOf(branch)} />
      <div class={styles.actions}>
        <button class={primary} name="branch" value={branch.name}>
          Open canvas
        </button>
      </div>
    </div>
  </form>
);

type Draft = { project: Project; draft: Listed; id: string };

// What the sessions of a branch changed and nobody proposed.
const DraftRow: FC<Draft> = ({ project, draft: { base, saved }, id }) => (
  <div class={rows.sheet}>
    <form class={styles.main} method="post" action={`/project/${project.id}/open`}>
      <span class={rows.glyph}>
        <Icon name="branch" />
      </span>
      <RowText name={base} detail={`Saved ${ago(saved)}`} />
      <div class={styles.actions}>
        <button class={quiet} type="button" popovertarget={id}>
          Discard
        </button>
        <button class={primary} name="branch" value={base}>
          Continue
        </button>
      </div>
    </form>
    <Confirm
      id={id}
      question={`Discard the changes on ${base}?`}
      yes="Discard changes"
      no="Keep them"
      action={`/project/${project.id}/discard`}
      branch={base}
    >
      They are not in any pull request, so they are lost.
    </Confirm>
  </div>
);

const BranchRow: FC<{ branch: Branch }> = ({ branch }) => (
  <li class={rows.item} data-name={`${branch.name} ${branch.pull?.title ?? ""}`}>
    <button class={rows.row} name="branch" value={branch.name}>
      <span class={rows.glyph}>
        <Icon name="branch" />
      </span>
      <RowText name={branch.name} detail={branch.pull?.title ?? branch.subject}>
        {branch.pull ? <span class={rows.side}>#{branch.pull.number}</span> : null}
      </RowText>
      <span class={rows.side}>{ago(branch.committed)}</span>
    </button>
  </li>
);

type Shown = {
  login: string;
  project: Project;

  // Undefined when the App can no longer read the repository.
  branches: Branches | undefined;
  search: string;

  // The session of this project that runs now.
  session: Open | undefined;

  // The changes that wait on other branches than the session's.
  drafts: Listed[];
};

export function showProject({ login, project, branches, search, session, drafts }: Shown) {
  const open = `/project/${project.id}/open`;
  const { main, others = [], total = 0 } = branches ?? {};

  // A branch with changes that wait has its own row, which opens it with them.
  const hasRow = ({ name }: Branch) =>
    name === session?.base || drafts.some((draft) => draft.base === name);
  const first = main && !session && !hasRow(main) ? main : undefined;
  const listed = main && !first ? [main, ...others] : others;
  const shown = listed.filter((branch) => !hasRow(branch));

  // The default branch is one of the total when nothing is searched for.
  const isWhole = search === "" && total <= others.length + 1;

  return showPage({
    title: nameOf(project.repo),
    crumbs: [PROJECTS, { name: nameOf(project.repo) }],
    login,
    children: (
      <>
        <Head title={nameOf(project.repo)} about={placeOf(project)}>
          <a class={quiet} href={`/project/${project.id}/settings`}>
            Settings
          </a>
        </Head>
        {branches ? null : (
          <p class={wrong} role="alert">
            GitHub did not list the branches of {project.repo}. Check that the Lienzo App can still
            read it, then reload the page.
          </p>
        )}
        {session ? <Running session={session} /> : null}
        {first ? <Main branch={first} open={open} /> : null}
        {drafts.length > 0 ? (
          <>
            <h2 class={section}>Changes you did not propose</h2>
            {drafts.map((draft, at) => (
              <DraftRow project={project} draft={draft} id={`discard-${at}`} />
            ))}
          </>
        ) : null}
        {shown.length > 0 || search ? (
          <>
            <h2 class={section}>Open another branch</h2>
            <FilteredSheet of="branch" search={search} isWhole={isWhole}>
              <form method="post" action={open}>
                <ul class={rows.list}>
                  {shown.map((branch) => (
                    <BranchRow branch={branch} />
                  ))}
                </ul>
              </form>
            </FilteredSheet>
            {total > others.length + 1 ? (
              <p class={styles.hint}>
                {others.length} of {total} branches are listed. Press Enter to search them all.
              </p>
            ) : null}
          </>
        ) : null}
      </>
    ),
  });
}

// What the last form sent came to.
export type Answer = {
  saved?: string | null;
  refused?: { typed: string; reason: string };
};

type Settings = {
  login: string;
  project: Project;
  folder: Folder | undefined;
  answer: Answer;
};

const Remove: FC<{ project: Project }> = ({ project }) => (
  <>
    <h2 class={section}>Remove project</h2>
    <div class={rows.sheet}>
      <div class={styles.main}>
        <span class={rows.text}>
          Its frames and settings are deleted here. The repository is not touched.
        </span>
        <button class={quiet} popovertarget="remove">
          Remove…
        </button>
      </div>
    </div>
    <Confirm
      id="remove"
      question={`Remove ${nameOf(project.repo)}?`}
      yes="Remove project"
      no="Keep it"
      action={`/project/${project.id}/remove`}
    >
      Its frames and settings cannot be brought back.
    </Confirm>
  </>
);

const Save: FC<{ isSaved: boolean }> = ({ isSaved }) => (
  <div class={styles.save}>
    {isSaved ? <span role="status">Saved. The next session uses it.</span> : null}
    <button class={primary}>Save</button>
  </div>
);

const Commands: FC<Omit<Settings, "login">> = ({ project, folder, answer }) => {
  const { dev, install } = project.config;
  const scripts = [...new Set([dev, ...(folder?.scripts ?? [])])];

  return (
    <form class={rows.sheet} method="post">
      <div class={styles.fields}>
        <div>
          <label class={styles.label} for="dev">
            Dev server
          </label>
          <div class={styles.select}>
            <select class={styles.input} id="dev" name="dev">
              {scripts.map((script) => (
                <option value={script} selected={script === dev}>
                  {script}
                </option>
              ))}
            </select>
            <Icon name="down" />
          </div>
          <p class={styles.hint}>The script of package.json that starts it.</p>
        </div>
        <div>
          <label class={styles.label} for="install">
            Install command
          </label>
          <input
            class={styles.input}
            id="install"
            name="install"
            value={install ?? ""}
            placeholder="Chosen from the lockfile"
            autocomplete="off"
            spellcheck={false}
          />
          <p class={styles.hint}>
            Fill it in only when the project needs more than its packages to start.
          </p>
        </div>
      </div>
      <Save isSaved={answer.saved === "commands"} />
    </form>
  );
};

const Network: FC<Omit<Settings, "login" | "folder">> = ({ project, answer }) => {
  const { refused, saved } = answer;

  return (
    <>
      <h2 class={section}>Network</h2>
      {refused ? (
        <p class={wrong} role="alert">
          {refused.reason}
        </p>
      ) : null}
      <form class={rows.sheet} method="post" action={`/project/${project.id}/network`}>
        <div class={styles.fields}>
          <div>
            <label class={styles.label} for="hosts">
              Sites the project reads from
            </label>
            <textarea
              class={styles.lines}
              id="hosts"
              name="hosts"
              rows={3}
              placeholder="api.example.com"
              autocapitalize="off"
              autocomplete="off"
              spellcheck={false}
              aria-describedby="hosts-hint"
              aria-invalid={refused ? "true" : undefined}
            >
              {refused?.typed ?? project.hosts.join("\n")}
            </textarea>
            <p class={styles.hint} id="hosts-hint">
              One to a line. A session reaches GitHub and the package registries, and nothing else
              until you add it here. The project's code can send data to these sites too.
            </p>
          </div>
        </div>
        <Save isSaved={saved === "network"} />
      </form>
    </>
  );
};

export const showSettings = ({ login, project, folder, answer }: Settings, status: number) =>
  showPage(
    {
      title: `Settings of ${nameOf(project.repo)}`,
      crumbs: [
        PROJECTS,
        { name: nameOf(project.repo), to: `/project/${project.id}` },
        { name: "Settings" },
      ],
      login,
      children: (
        <>
          <Head title="Settings" about={placeOf(project)} />
          {folder?.hasConfig ? (
            <div class={rows.sheet}>
              <p class={rows.empty}>
                This repository has its own lienzo.json, so sessions use that file. Change the
                settings there.
              </p>
            </div>
          ) : (
            <Commands project={project} folder={folder} answer={answer} />
          )}
          <Network project={project} answer={answer} />
          <Remove project={project} />
        </>
      ),
    },
    status,
  );
