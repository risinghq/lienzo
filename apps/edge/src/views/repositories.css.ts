import { css } from "hono/css";
import { color } from "../lib/tokens.ts";

export const accounts = css`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  margin: 0 0 16px;
  padding: 0;
`;

export const account = css`
  align-items: center;
  border-radius: 18px;
  box-shadow: inset 0 0 0 1px ${color.line};
  box-sizing: border-box;
  color: ${color.ink};
  display: flex;
  gap: 8px;
  max-width: 100%;
  min-height: 36px;
  padding: 4px 14px 4px 8px;
  text-decoration: none;

  &[aria-current] {
    background: ${color.surface};
    box-shadow:
      inset 0 0 0 1.5px ${color.accent},
      ${color.lift};
    color: ${color.inkStrong};
    font-weight: 500;
  }

  &:focus-visible {
    outline: 2px solid ${color.accent};
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: ${color.surface};
    }
  }

  @media (pointer: coarse) {
    border-radius: 22px;
    min-height: 44px;
  }
`;

export const login = css`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const state = css`
  color: ${color.inkMuted};
  flex: none;
  font-weight: 400;
`;

export const told = css`
  background: ${color.surface};
  border-radius: 10px;
  box-shadow: 0 0 0 1px ${color.line};
  color: ${color.inkStrong};
  margin: 0 0 16px;
  padding: 10px 14px;
`;
