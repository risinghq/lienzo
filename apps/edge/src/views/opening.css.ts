import { css } from "hono/css";
import { color } from "../lib/tokens.ts";
import { spinner } from "./button.css.ts";

export const card = css`
  margin: 12vh auto 0;
  max-width: 420px;
`;

export const text = css`
  margin: 8px 0 0;
  overflow-wrap: anywhere;
`;

export const actions = css`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 20px;
`;

export const steps = css`
  display: grid;
  gap: 12px;
  list-style: none;
  margin: 20px 0 24px;
  padding: 0;
`;

// One cell holds the sign of a step: a dot while it waits, a spinner while it
// runs and a check once it is done, so its words never move.
export const step = css`
  align-items: center;
  color: ${color.inkMuted};
  display: grid;
  gap: 10px;
  grid-template-columns: 16px minmax(0, 1fr);
  overflow-wrap: anywhere;
  transition: color var(--motion-enter);

  &::before,
  & > svg {
    grid-area: 1 / 1;
    justify-self: center;
  }

  &::before {
    background: ${color.lineStrong};
    border-radius: 50%;
    content: "";
    height: 6px;
    width: 6px;
  }

  & > svg {
    opacity: 0;
    scale: 0.6;
    transition:
      opacity var(--motion-enter),
      scale var(--motion-enter);
  }

  &[aria-current] {
    color: ${color.inkStrong};
    font-weight: 500;
  }

  &[aria-current]::before {
    ${spinner}
    background: none;
    color: ${color.accent};
  }

  &[data-done]::before {
    opacity: 0;
  }

  &[data-done] > svg {
    color: ${color.good};
    opacity: 1;
    scale: 1;
  }
`;

export const reason = css`
  background: ${color.surface};
  border-radius: 10px;
  box-shadow: 0 0 0 1px ${color.line};
  color: ${color.inkStrong};
  font:
    12px/18px ui-monospace,
    monospace;
  margin: 16px 0 0;
  max-height: 40vh;
  overflow: auto;
  overflow-wrap: anywhere;
  padding: 12px 14px;
  white-space: pre-wrap;
`;
