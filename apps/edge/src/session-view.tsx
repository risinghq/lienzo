import type { FC } from "hono/jsx";
import { css } from "hono/css";
import { propose } from "./propose.ts";
import { shareMenu } from "./share-menu.ts";
import { color } from "./tokens.ts";
import type { Project } from "./db.ts";
import { primary, spinner } from "./views/button.css.ts";
import { Confirm } from "./views/confirm.tsx";
import { Document, respond } from "./views/document.tsx";
import { nameOf } from "./views/projects.tsx";

const CARD_SHADOW = `0 0 0 1px ${color.line}, 0 1px 2px rgb(0 0 0 / 6%), 0 8px 24px -6px rgb(0 0 0 / 14%)`;

const body = css`
  background: ${color.canvas};
  color: ${color.ink};
  color-scheme: light dark;
  font:
    13px/18px Geist,
    system-ui,
    sans-serif;
  margin: 0;
  overflow: hidden;
`;

const canvas = css`
  border: 0;
  height: 100%;
  inset: 0;
  position: fixed;
  width: 100%;
`;

// The shell keeps this corner free: its own cards start 60px from the top.
const controls = css`
  align-items: center;
  background: ${color.surface};
  border-radius: 12px;
  box-shadow: ${CARD_SHADOW};
  display: flex;
  gap: 4px;
  padding: 6px;
  position: fixed;
  right: 12px;
  top: 12px;
`;

const control = css`
  background: none;
  border: 0;
  border-radius: 6px;
  box-sizing: border-box;
  color: ${color.inkMuted};
  cursor: pointer;
  font: inherit;
  font-weight: 500;
  height: 28px;
  padding: 5px 10px;
  text-decoration: none;
  transition: scale var(--motion-feedback);

  &:active {
    scale: 0.98;
  }

  &:focus-visible {
    outline: 2px solid ${color.accent};
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: ${color.raised};
      color: ${color.inkStrong};
    }
  }

  @media (pointer: coarse) {
    align-content: center;
    height: 44px;
  }
`;

const main = css`
  background: ${color.inkStrong};
  border: 0;
  border-radius: 6px;
  color: ${color.surface};
  cursor: pointer;
  font: inherit;
  font-weight: 500;
  height: 28px;
  padding: 5px 10px;
  transition: scale var(--motion-feedback);

  &:active {
    scale: 0.98;
  }

  &:focus-visible {
    outline: 2px solid ${color.accent};
    outline-offset: 1px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      opacity: 0.88;
    }
  }

  @media (pointer: coarse) {
    height: 44px;
  }
`;

const popover = css`
  background: ${color.surface};
  border: 0;
  border-radius: 12px;
  box-shadow: ${CARD_SHADOW};
  box-sizing: border-box;
  color: ${color.ink};
  inset: 60px 12px auto auto;
  margin: 0;
  max-width: calc(100vw - 24px);
  transform-origin: top right;
  width: 288px;

  @media (pointer: coarse) {
    top: 76px;
  }
`;

const form = css`
  padding: 12px;
`;

const label = css`
  color: ${color.inkStrong};
  display: block;
  font-weight: 500;
`;

const field = css`
  background: ${color.raised};
  border: 1px solid transparent;
  border-radius: 6px;
  box-sizing: border-box;
  color: ${color.inkStrong};
  font: inherit;
  margin: 8px 0;
  outline: none;
  padding: 5px 8px;
  width: 100%;

  &:focus {
    border-color: ${color.accent};
  }

  /* iOS zooms into a field whose text is smaller. */
  @media (pointer: coarse) {
    font-size: 16px;
    min-height: 44px;
  }
`;

const about = css`
  color: ${color.inkMuted};
  margin: 0 0 12px;
`;

const said = css`
  margin: 12px 0 0;
  overflow-wrap: anywhere;

  &:empty {
    display: none;
  }

  & a {
    color: ${color.accent};
  }
`;

const menu = css`
  padding: 6px;
`;

const choice = css`
  background: none;
  border: 0;
  border-radius: 6px;
  color: ${color.inkStrong};
  cursor: pointer;
  display: block;
  font: inherit;
  padding: 7px 8px;
  position: relative;
  text-align: start;
  width: 100%;

  &:focus-visible {
    outline: 2px solid ${color.accent};
  }

  &[aria-busy="true"]::after {
    ${spinner}
    inset: 0 8px 0 auto;
    margin: auto;
    position: absolute;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: ${color.raised};
    }
  }

  @media (pointer: coarse) {
    min-height: 44px;
  }
`;

// Under every button of the menu, so what it says moves none of them.
const shared = css`
  border-top: 1px solid ${color.line};
  color: ${color.inkMuted};
  margin: 6px 0 0;
  overflow-wrap: anywhere;
  padding: 10px 8px 6px;

  &:empty {
    display: none;
  }
`;

const byHand = css`
  ${field}
  display: block;
  margin: 0 8px 8px;
  width: calc(100% - 16px);

  &[hidden] {
    display: none;
  }
`;

const last = css`
  border-top: 1px solid ${color.line};
  margin-top: 6px;
  padding-top: 6px;
`;

const PROPOSE = `(${propose})(document.getElementById("propose"), document.getElementById("said"), fetch, () => document.createElement("a"))`;

const SHARE = `(${shareMenu})(document.getElementById("share"), document.getElementById("revoke"), document.getElementById("shared"), document.getElementById("by-hand"), fetch, (text) => navigator.clipboard.writeText(text), () => location.reload())`;

// A press inside a frame does not reach this document, so the browser leaves
// an open popover over the canvas. The frame taking the focus closes it.
const CLOSE = `addEventListener("blur", () => { if (document.activeElement?.tagName === "IFRAME") document.querySelector(":popover-open")?.hidePopover(); })`;

type Session = {
  id: string;
  login: string;
  base: string;
  frame: string;

  // Undefined once its owner removed it.
  project: Project | undefined;
};

// These controls act as the signed-in login. The canvas runs the project's own
// code on another origin, so they stay in this document and off that one.
const SessionShell: FC<Session> = ({ id, login, base, frame, project }) => (
  <>
    <iframe class={canvas} src={frame} title="Canvas" />

    <header class={controls}>
      <a class={control} href={project ? `/project/${project.id}` : "/app"}>
        {project ? nameOf(project.repo) : "Projects"}
      </a>
      <button class={control} popovertarget="share">
        Share
      </button>
      <button class={main} popovertarget="propose">
        Propose
      </button>
    </header>

    <form
      class={css`
        ${popover} ${form}
      `}
      id="propose"
      popover="auto"
      data-enter="scale"
      data-id={id}
      data-base={base}
    >
      <label class={label} for="title">
        Title of the pull request
      </label>
      <input class={field} id="title" name="title" autocomplete="off" required autofocus />
      <p class={about}>
        It opens as @{login}. Changes you do not propose are lost when the session stops.
      </p>
      <button class={primary}>Open pull request</button>
      <p class={said} id="said" role="status" />
    </form>

    <div
      class={css`
        ${popover} ${menu}
      `}
      id="share"
      popover="auto"
      data-enter="scale"
      data-id={id}
      aria-label="Share"
      role="group"
    >
      <button class={choice} data-role="viewer">
        Copy view link
      </button>
      <button class={choice} data-role="editor">
        Copy edit link
      </button>
      <button class={choice} data-role="agent">
        Copy command for Claude Code
      </button>
      <div class={last}>
        <button class={choice} popovertarget="revoke">
          Revoke all links
        </button>
      </div>
      <p class={shared} id="shared" role="status" />
      <input class={byHand} id="by-hand" aria-label="Text to copy" readonly hidden />

      {/* Inside the menu, so opening the question leaves the menu open. */}
      <Confirm id="revoke" question="Revoke all links?" yes="Revoke all links" no="Keep them">
        Every link and agent token you shared stops working. The canvas on this page opens again.
      </Confirm>
    </div>

    <script dangerouslySetInnerHTML={{ __html: PROPOSE }} />
    <script dangerouslySetInnerHTML={{ __html: SHARE }} />
    <script dangerouslySetInnerHTML={{ __html: CLOSE }} />
  </>
);

export const renderSession = (session: Session) =>
  respond(
    <Document
      title={`${session.base} · ${session.project ? nameOf(session.project.repo) : "lienzo"}`}
      body={body}
    >
      <SessionShell {...session} />
    </Document>,
  );
