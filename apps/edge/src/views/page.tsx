import type { Child, FC } from "hono/jsx";
import { MARK } from "../lib/tokens.ts";
import { Document, respond } from "./document.tsx";
import * as styles from "./page.css.ts";
import { holdForms } from "./scripts.ts";

// A step on the way to this page. The page itself has no address to go to. The
// first page has no steps, and shows the product's name in their place.
export type Crumb = { name: string; to?: string };

type Shown = {
  title: string;
  crumbs?: Crumb[];

  // Who is signed in. A page anyone may see names nobody.
  login?: string;
  site?: string;
  children?: Child;
};

const HOLD = `(${holdForms})(addEventListener, document)`;

export const avatarOf = (login: string, size: number) =>
  `https://github.com/${encodeURIComponent(login)}.png?size=${size * 2}`;

export const Avatar: FC<{ login: string; size: number }> = ({ login, size }) => (
  <img class={styles.avatar} src={avatarOf(login, size)} alt="" width={size} height={size} />
);

const Account: FC<{ login: string }> = ({ login }) => (
  <>
    <button class={styles.account} popovertarget="account" aria-label={`Account of ${login}`}>
      <Avatar login={login} size={24} />
    </button>
    <div class={styles.menu} id="account" popover="auto" data-enter="scale">
      <p class={styles.who}>@{login}</p>
      <form method="post" action="/_cloud/logout">
        <button class={styles.choice}>Sign out</button>
      </form>
    </div>
  </>
);

// The session page shows a host inside a frame, so a link leaves the frame.
const Page: FC<Shown> = ({ title, crumbs = [], login, site = "", children }) => (
  <Document title={`${title} · lienzo`} body={styles.body} site={site || undefined}>
    <header class={styles.bar}>
      <a class={styles.mark} href={`${site}/app`} target="_top" aria-label="lienzo">
        <img src={`${site}${MARK}`} alt="" width={20} height={20} />
        {crumbs.length === 0 ? <span class={styles.name}>lienzo</span> : null}
      </a>
      <ol class={styles.crumbs}>
        {crumbs.map(({ name, to }) => (
          <li class={styles.crumb}>{to ? <a href={to}>{name}</a> : <span>{name}</span>}</li>
        ))}
      </ol>
      {login ? <Account login={login} /> : null}
    </header>
    <main class={styles.main}>{children}</main>
    <script dangerouslySetInnerHTML={{ __html: HOLD }} />
  </Document>
);

export const Head: FC<{ title: string; about?: Child; children?: Child }> = ({
  title,
  about,
  children,
}) => (
  <div class={styles.head}>
    <div class={styles.heading}>
      <h1 class={styles.title}>{title}</h1>
      {about ? <p class={styles.about}>{about}</p> : null}
    </div>
    {children}
  </div>
);

export const showPage = ({ children, ...page }: Shown, status = 200): Promise<Response> =>
  respond(<Page {...page}>{children}</Page>, status);
