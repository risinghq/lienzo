import { css, keyframes } from "hono/css";
import { color } from "../tokens.ts";

const pass = keyframes`
  from {
    translate: -100%;
  }

  to {
    translate: 250%;
  }
`;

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

// How far a start has come is not known, only that it goes on.
export const track = css`
  background: ${color.lineStrong};
  border-radius: 2px;
  height: 3px;
  margin: 20px 0;
  overflow: hidden;

  &::before {
    animation: ${pass} 1.6s ease-in-out infinite;
    background: ${color.accent};
    border-radius: inherit;
    content: "";
    display: block;
    height: 100%;
    width: 40%;
  }

  @media (prefers-reduced-motion: reduce) {
    &::before {
      animation-duration: 6s;
    }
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
