import { css } from "hono/css";
import { color } from "../lib/tokens.ts";

export const body = css`
  background: ${color.canvas};
  color: ${color.ink};
  color-scheme: light dark;
  font:
    14px/20px Geist,
    system-ui,
    sans-serif;
  margin: 0;
  -webkit-text-size-adjust: 100%;
`;

export const bar = css`
  align-items: center;
  box-sizing: border-box;
  display: flex;
  gap: 4px;
  height: 52px;
  padding: 0 16px;
`;

export const crumbs = css`
  align-items: center;
  display: flex;
  flex: 1;
  font-weight: 500;
  gap: 2px;
  list-style: none;
  margin: 0;
  min-width: 0;
  padding: 0;
`;

export const crumb = css`
  align-items: center;
  color: ${color.inkMuted};
  display: flex;
  min-width: 0;

  &:not(:first-child)::before {
    color: ${color.inkMuted};
    content: "/";
    opacity: 0.6;
  }

  &:last-child {
    color: ${color.inkStrong};
  }

  & > * {
    border-radius: 6px;
    color: inherit;
    overflow: hidden;
    padding: 6px 8px;
    text-decoration: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  & > a:focus-visible {
    outline: 2px solid ${color.accent};
  }

  @media (hover: hover) and (pointer: fine) {
    & > a:hover {
      color: ${color.inkStrong};
    }
  }
`;

export const mark = css`
  align-items: center;
  border-radius: 6px;
  color: ${color.inkStrong};
  display: flex;
  flex: none;
  padding: 4px;
  text-decoration: none;

  &:focus-visible {
    outline: 2px solid ${color.accent};
  }
`;

export const name = css`
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.01em;
  padding: 0 4px 0 8px;
`;

export const account = css`
  background: none;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  display: flex;
  flex: none;
  padding: 4px;

  &:focus-visible {
    outline: 2px solid ${color.accent};
  }
`;

export const avatar = css`
  background: ${color.raised};
  border-radius: 50%;
  display: block;
  flex: none;
  outline: 1px solid ${color.line};
  outline-offset: -1px;
`;

export const menu = css`
  background: ${color.surface};
  border: 0;
  border-radius: 10px;
  box-shadow: ${color.float};
  color: ${color.ink};
  inset: 48px 16px auto auto;
  margin: 0;
  min-width: 180px;
  padding: 4px;
  transform-origin: top right;
`;

export const who = css`
  color: ${color.inkMuted};
  margin: 0;
  padding: 6px 8px;
`;

export const choice = css`
  background: none;
  border: 0;
  border-radius: 6px;
  color: ${color.inkStrong};
  cursor: pointer;
  font: inherit;
  padding: 6px 8px;
  text-align: start;
  width: 100%;

  &:focus-visible {
    outline: 2px solid ${color.accent};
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

export const main = css`
  box-sizing: border-box;
  margin: 0 auto;
  max-width: 760px;
  padding: 40px 20px 80px;

  @media (max-width: 700px) {
    padding: 20px 16px 64px;
  }
`;

export const head = css`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 20px;
`;

export const heading = css`
  flex: 1;
  min-width: 0;
`;

export const title = css`
  color: ${color.inkStrong};
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 28px;
  margin: 0;
  overflow-wrap: anywhere;
`;

export const about = css`
  color: ${color.inkMuted};
  margin: 2px 0 0;
  overflow-wrap: anywhere;
`;

export const section = css`
  color: ${color.inkStrong};
  font-size: 14px;
  font-weight: 600;
  margin: 32px 0 12px;
`;

export const foot = css`
  color: ${color.inkMuted};
  margin: 16px 0 0;
`;

export const link = css`
  color: ${color.accent};
  text-underline-offset: 2px;

  &:focus-visible {
    border-radius: 2px;
    outline: 2px solid ${color.accent};
    outline-offset: 2px;
  }
`;

export const wrong = css`
  background: ${color.surface};
  border-radius: 10px;
  box-shadow: 0 0 0 1px ${color.danger};
  color: ${color.inkStrong};
  margin: 0 0 20px;
  overflow-wrap: anywhere;
  padding: 10px 14px;
`;
