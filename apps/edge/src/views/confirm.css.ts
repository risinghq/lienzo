import { css } from "hono/css";
import { color } from "../lib/tokens.ts";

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

export const loss = css`
  margin: 0;
`;

export const answers = css`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 20px;
`;
