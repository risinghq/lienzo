import { css } from "hono/css";
import { color } from "../lib/tokens.ts";
import { spinner } from "./button.css.ts";

export const sheet = css`
  background: ${color.surface};
  border-radius: 12px;
  box-shadow:
    0 0 0 1px ${color.line},
    ${color.lift};
  overflow: hidden;
`;

export const list = css`
  list-style: none;
  margin: 0;
  padding: 0;
`;

export const item = css`
  &:not([hidden]) ~ & {
    border-top: 1px solid ${color.line};
  }
`;

// The whole row is one link or one submit button.
export const row = css`
  align-items: center;
  background: none;
  border: 0;
  box-sizing: border-box;
  color: ${color.ink};
  cursor: pointer;
  display: flex;
  font: inherit;
  gap: 12px;
  min-height: 60px;
  padding: 10px 16px;
  position: relative;
  text-align: start;
  text-decoration: none;
  width: 100%;

  &:focus-visible {
    outline: 2px solid ${color.accent};
    outline-offset: -2px;
  }

  /* The spinner takes the place of what ends the row. */
  &[aria-busy="true"] > :last-child:not(:first-child) {
    visibility: hidden;
  }

  &[aria-busy="true"]::after {
    ${spinner}
    inset: 0 16px 0 auto;
    margin: auto;
    position: absolute;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: ${color.tint};
    }
  }
`;

export const glyph = css`
  color: ${color.inkMuted};
  display: flex;
  flex: none;
`;

export const text = css`
  flex: 1;
  min-width: 0;
`;

export const name = css`
  align-items: center;
  color: ${color.inkStrong};
  display: flex;
  font-weight: 500;
  gap: 6px;

  & > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

export const detail = css`
  color: ${color.inkMuted};
  display: block;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const side = css`
  color: ${color.inkMuted};
  flex: none;
  font-size: 13px;
`;

export const running = css`
  align-items: center;
  color: ${color.inkStrong};
  display: inline-flex;
  flex: none;
  font-size: 13px;
  gap: 6px;

  &::before {
    background: ${color.good};
    border-radius: 50%;
    content: "";
    height: 7px;
    width: 7px;
  }
`;

export const filter = css`
  align-items: center;
  border-bottom: 1px solid ${color.line};
  color: ${color.inkMuted};
  display: flex;
  gap: 12px;
  padding: 0 16px;

  &:focus-within {
    box-shadow: inset 0 -1px ${color.accent};
  }
`;

export const field = css`
  appearance: none;
  background: none;
  border: 0;
  color: ${color.inkStrong};
  flex: 1;
  font: inherit;
  height: 44px;
  min-width: 0;
  outline: none;
  padding: 0;

  &::placeholder {
    color: ${color.inkMuted};
    opacity: 1;
  }

  @media (pointer: coarse) {
    font-size: 16px;
  }
`;

export const empty = css`
  color: ${color.inkMuted};
  display: grid;
  gap: 16px;
  justify-items: center;
  margin: 0;
  padding: 32px 16px;
  text-align: center;

  & p {
    margin: 0;
  }
`;
