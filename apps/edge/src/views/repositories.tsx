import type { FC } from "hono/jsx";
import {
  APP_OWNER,
  installUrl,
  VISIBILITY_URL,
  type Installation,
  type Repo,
} from "../github/installations.ts";
import type { Account, Reach } from "../github/reach.ts";
import { primary } from "./button.css.ts";
import { Icon } from "./icons.tsx";
import { Avatar, Head, showPage } from "./page.tsx";
import { foot, link, wrong } from "./page.css.ts";
import { nameOf, PROJECTS } from "./projects.tsx";
import * as styles from "./repositories.css.ts";
import { ago, FilteredSheet, RowText } from "./rows.tsx";
import * as rows from "./rows.css.ts";

const addressOf = (login: string) => `/app/new?account=${encodeURIComponent(login)}`;

const Accounts: FC<{ accounts: Account[]; chosen: Account; isPublic: boolean }> = ({
  accounts,
  chosen,
  isPublic,
}) => (
  <nav aria-label="GitHub account">
    <ul class={styles.accounts}>
      {accounts.map((account) => (
        <li>
          <a
            class={styles.account}
            href={addressOf(account.login)}
            aria-current={account === chosen ? "true" : undefined}
          >
            <Avatar login={account.login} size={20} />
            <span class={styles.login}>{account.login}</span>
            {account.installation ? null : <span class={styles.state}>Not installed</span>}
          </a>
        </li>
      ))}
      {isPublic ? (
        <li>
          <a class={styles.account} href={installUrl()}>
            <Icon name="plus" />
            Another account
          </a>
        </li>
      ) : null}
    </ul>
  </nav>
);

const RepoRow: FC<{ repo: Repo; isAdded: boolean }> = ({ repo, isAdded }) => (
  <li class={rows.item} data-name={repo.name}>
    <button class={rows.row} name="repo" value={repo.name}>
      <RowText name={nameOf(repo.name)} detail={isAdded ? "Already a project" : undefined}>
        {repo.isPrivate ? (
          <span class={rows.glyph} title="Private">
            <Icon name="lock" />
          </span>
        ) : null}
      </RowText>
      {repo.pushed ? <span class={rows.side}>{ago(repo.pushed)}</span> : null}
    </button>
  </li>
);

const NotInstalled: FC<{ account: Account }> = ({ account }) => (
  <div class={rows.sheet}>
    <div class={rows.empty}>
      <p>
        lienzo is not installed on {account.login} yet. On GitHub you choose which of its
        repositories it reads, and then you come back here.
      </p>
      <a class={primary} href={installUrl(account.id)}>
        Install on {account.login}
      </a>
    </div>
  </div>
);

// GitHub shows a page that does not exist to anyone who follows the
// installation address of a private App.
const NotPublic: FC<{ account: Account; isWithOwner: boolean }> = ({ account, isWithOwner }) => (
  <div class={rows.sheet}>
    <div class={rows.empty}>
      <p>
        {isWithOwner
          ? `lienzo cannot be installed on ${account.login} yet. Its GitHub App is private, so GitHub offers it to ${APP_OWNER} only. An owner of ${APP_OWNER} can make it public, and then you install it here.`
          : `lienzo cannot be installed on ${account.login} yet. It is not open to every GitHub account.`}
      </p>
      {isWithOwner ? (
        <a class={primary} href={VISIBILITY_URL}>
          Make the App public on GitHub
        </a>
      ) : null}
    </div>
  </div>
);

const NoRepository: FC<{ login: string; installation: Installation }> = ({
  login,
  installation,
}) => (
  <div class={rows.sheet}>
    <div class={rows.empty}>
      <p>There is no repository of {login} that both you and lienzo can read.</p>
      <a class={primary} href={installation.html_url}>
        Choose repositories on GitHub
      </a>
    </div>
  </div>
);

const Repositories: FC<{ account: Account; repos: Repo[]; added: Set<string> }> = ({
  account: { login, installation },
  repos,
  added,
}) => (
  <>
    <FilteredSheet of="repository">
      <form method="post" action={addressOf(login)}>
        <ul class={rows.list}>
          {repos.map((repo) => (
            <RepoRow repo={repo} isAdded={added.has(repo.name)} />
          ))}
        </ul>
      </form>
    </FilteredSheet>
    <p class={foot}>
      {installation!.repository_selection === "all"
        ? `lienzo reads every repository of ${login}. `
        : `Missing one? lienzo reads only the repositories chosen for ${login}. `}
      <a class={link} href={installation!.html_url}>
        Change it on GitHub
      </a>
    </p>
  </>
);

type Shown = {
  login: string;
  reach: Reach;

  // The repositories that are projects already.
  added: Set<string>;

  // No project yet, so this list is the first thing a person sees.
  isFirst: boolean;
  problem?: string;
};

export const showRepositories = (
  { login, reach, added, isFirst, problem }: Shown,
  status = 200,
) => {
  const { accounts, chosen, repos, isAsked, isPublic, isWithOwner } = reach;
  const title = isFirst ? "Open your first project" : "Add a project";

  return showPage(
    {
      title,
      crumbs: isFirst ? [] : [PROJECTS, { name: "Add" }],
      login,
      children: (
        <>
          <Head
            title={title}
            about="Choose a repository. Nothing is added to it: lienzo keeps its settings here."
          />
          {problem ? (
            <p class={wrong} role="alert">
              {problem}
            </p>
          ) : null}
          {isAsked ? (
            <p class={styles.told} role="status">
              GitHub sent your request to the owners of that account. Its repositories appear here
              once one of them approves it.
            </p>
          ) : null}
          <Accounts accounts={accounts} chosen={chosen} isPublic={isPublic} />
          {!chosen.installation && !isPublic ? (
            <NotPublic account={chosen} isWithOwner={isWithOwner} />
          ) : !chosen.installation ? (
            <NotInstalled account={chosen} />
          ) : repos.length === 0 ? (
            <NoRepository login={chosen.login} installation={chosen.installation} />
          ) : (
            <Repositories account={chosen} repos={repos} added={added} />
          )}
        </>
      ),
    },
    status,
  );
};
