import { css, keyframes } from "hono/css";
import { color } from "../lib/tokens.ts";

const turn = keyframes`
  to {
    rotate: 1turn;
  }
`;

// Turns while something is on its way.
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
  position: relative;
  text-decoration: none;
  transition: scale var(--motion-feedback);
  white-space: nowrap;

  &:active {
    scale: 0.98;
  }

  &:focus-visible {
    outline: 2px solid ${color.accent};
    outline-offset: 2px;
  }

  /* The spinner takes the place of the label, so the button keeps its width. */
  &[aria-busy="true"] {
    color: transparent;
  }

  &[aria-busy="true"]::after {
    ${spinner}
    color: var(--label);
    inset: 0;
    margin: auto;
    position: absolute;
  }

  @media (pointer: coarse) {
    height: 44px;
    padding: 0 16px;
  }
`;

export const primary = css`
  ${button}
  --label: ${color.accentInk};
  background: ${color.accent};
  color: var(--label);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      opacity: 0.9;
    }
  }
`;

export const quiet = css`
  ${button}
  --label: ${color.inkStrong};
  background: ${color.surface};
  box-shadow:
    0 0 0 1px ${color.lineStrong},
    ${color.lift};
  color: var(--label);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: ${color.raised};
    }
  }
`;

export const danger = css`
  ${button}
  --label: ${color.accentInk};
  background: ${color.danger};
  color: var(--label);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      opacity: 0.9;
    }
  }
`;
