import { css, keyframes } from "hono/css";
import { color } from "../tokens.ts";

const turn = keyframes`
  to {
    rotate: 1turn;
  }
`;

// Turns while the form it is in is on its way.
export const spinner = css`
  animation: ${turn} 0.8s linear infinite;
  border: 1.5px solid currentColor;
  border-radius: 50%;
  border-right-color: transparent;
  box-sizing: border-box;
  content: "";
  flex: none;
  height: 14px;
  width: 14px;
`;

const button = css`
  align-items: center;
  border: 0;
  border-radius: 6px;
  box-sizing: border-box;
  cursor: pointer;
  display: inline-flex;
  flex: none;
  font: inherit;
  font-weight: 500;
  gap: 6px;
  height: 32px;
  justify-content: center;
  padding: 0 12px;
  text-decoration: none;
  white-space: nowrap;

  &:focus-visible {
    outline: 2px solid ${color.accent};
    outline-offset: 2px;
  }

  &[aria-busy="true"]::after {
    ${spinner}
  }

  @media (pointer: coarse) {
    height: 44px;
    padding: 0 16px;
  }
`;

export const primary = css`
  ${button}
  background: ${color.accent};
  color: ${color.accentInk};

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      opacity: 0.9;
    }
  }
`;

export const quiet = css`
  ${button}
  background: ${color.surface};
  box-shadow:
    0 0 0 1px ${color.lineStrong},
    ${color.lift};
  color: ${color.inkStrong};

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: ${color.raised};
    }
  }
`;

export const danger = css`
  ${button}
  background: ${color.danger};
  color: ${color.accentInk};
`;
