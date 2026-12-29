import { css } from "hono/css";
import { color } from "../tokens.ts";

// The branch most people open, or the session that already runs.
export const main = css`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 16px;
`;

export const actions = css`
  display: flex;
  gap: 8px;

  @media (max-width: 700px) {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    width: 100%;

    & > form {
      display: grid;
    }
  }
`;

export const fields = css`
  display: grid;
  gap: 20px;
  padding: 20px;
`;

export const label = css`
  color: ${color.inkStrong};
  display: block;
  font-weight: 500;
  margin-bottom: 6px;
`;

export const input = css`
  appearance: none;
  background: ${color.surface};
  border: 1px solid ${color.lineStrong};
  border-radius: 6px;
  box-sizing: border-box;
  color: ${color.inkStrong};
  font: inherit;
  height: 36px;
  padding: 0 10px;
  width: 100%;

  &:focus-visible {
    border-color: ${color.accent};
    outline: 1px solid ${color.accent};
  }

  @media (pointer: coarse) {
    font-size: 16px;
    height: 44px;
  }
`;

// The browser's own arrow sits against the edge, so the select draws this one.
export const select = css`
  align-items: center;
  color: ${color.inkMuted};
  display: grid;

  & > * {
    grid-area: 1 / 1;
  }

  & > svg {
    justify-self: end;
    margin-right: 10px;
    pointer-events: none;
  }
`;

export const hint = css`
  color: ${color.inkMuted};
  font-size: 13px;
  margin: 6px 0 0;
`;

export const save = css`
  align-items: center;
  border-top: 1px solid ${color.line};
  color: ${color.inkMuted};
  display: flex;
  gap: 12px;
  justify-content: flex-end;
  padding: 12px 20px;
`;

export const confirm = css`
  background: ${color.surface};
  border: 0;
  border-radius: 12px;
  box-shadow: ${color.float};
  box-sizing: border-box;
  color: ${color.ink};
  margin: auto;
  max-width: calc(100vw - 32px);
  padding: 20px;
  width: 400px;

  &::backdrop {
    background: rgb(0 0 0 / 30%);
  }
`;

export const question = css`
  color: ${color.inkStrong};
  font-size: 16px;
  font-weight: 600;
  margin: 0 0 8px;
`;

export const answers = css`
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 20px;
`;
