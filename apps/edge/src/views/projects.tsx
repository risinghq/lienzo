import type { FC } from "hono/jsx";
import type { Listed } from "../records/db.ts";
import { primary } from "./button.css.ts";
import { Icon } from "./icons.tsx";
import { Avatar, Head, showPage } from "./page.tsx";
import { ago, FilteredSheet, RowText } from "./rows.tsx";
import * as rows from "./rows.css.ts";

// From here on, a list is long enough to search.
const MANY = 8;

export const PROJECTS = { name: "Projects", to: "/app" };

const ownerOf = (repo: string) => repo.split("/")[0]!;
export const nameOf = (repo: string) => repo.split("/")[1]!;

const ProjectRow: FC<{ project: Listed; isRunning: boolean }> = ({ project, isRunning }) => {
  const { id, repo, root, opened } = project;

  return (
    <li class={rows.item} data-name={`${repo}/${root}`}>
      <a class={rows.row} href={`/project/${id}`}>
        <Avatar login={ownerOf(repo)} size={28} />
        <RowText name={nameOf(repo)} detail={[ownerOf(repo), root].filter(Boolean).join(" · ")} />
        {isRunning ? (
          <span class={rows.running}>Running</span>
        ) : (
          <span class={rows.side}>{opened === null ? "Not opened yet" : ago(opened)}</span>
        )}
      </a>
    </li>
  );
};

type Projects = { login: string; projects: Listed[]; running: string | null };

export const showProjects = ({ login, projects, running }: Projects) => {
  const list = (
    <ul class={rows.list}>
      {projects.map((project) => (
        <ProjectRow project={project} isRunning={project.id === running} />
      ))}
    </ul>
  );

  return showPage({
    title: "Projects",
    login,
    children: (
      <>
        <Head title="Projects">
          <a class={primary} href="/app/new">
            <Icon name="plus" />
            Add project
          </a>
        </Head>
        {projects.length < MANY ? (
          <div class={rows.sheet}>{list}</div>
        ) : (
          <FilteredSheet of="project">{list}</FilteredSheet>
        )}
      </>
    ),
  });
};

type Apps = { login: string; repo: string; apps: string[] };

// A repository with several apps: each is a project of its own.
export const showApps = ({ login, repo, apps }: Apps) =>
  showPage({
    title: "Choose an app",
    crumbs: [PROJECTS, { name: "Add", to: "/app/new" }, { name: nameOf(repo) }],
    login,
    children: (
      <>
        <Head
          title={`Which app in ${nameOf(repo)}?`}
          about="Each one opens as a project of its own."
        />
        <form class={rows.sheet} method="post" action="/app/new">
          <input type="hidden" name="repo" value={repo} />
          <ul class={rows.list}>
            {apps.map((root) => (
              <li class={rows.item}>
                <button class={rows.row} name="root" value={root}>
                  <span class={rows.glyph}>
                    <Icon name="folder" />
                  </span>
                  <RowText name={root || "The repository's top folder"} />
                  <span class={rows.glyph}>
                    <Icon name="chevron" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </form>
      </>
    ),
  });
