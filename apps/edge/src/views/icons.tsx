import type { FC } from "hono/jsx";

const PATHS = {
  branch:
    "M4.5 2.5v7.25M4.5 9.75a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5ZM11.5 2.75a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5ZM11.5 6.25a5.25 5.25 0 0 1-5.25 5.25",
  check: "m4 8.5 2.75 2.75L12 5.5",
  chevron: "m6 4 4 4-4 4",
  down: "m4 6 4 4 4-4",
  folder:
    "M2.5 4.5a1 1 0 0 1 1-1h2.6l1.5 1.5h4.9a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z",
  lock: "M4.5 7.25h7v5.25h-7zM6 7.25V5.5a2 2 0 0 1 4 0v1.75",
  plus: "M8 3.5v9M3.5 8h9",
  search: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM10.3 10.3l3.2 3.2",
};

export const Icon: FC<{ name: keyof typeof PATHS }> = ({ name }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.25"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d={PATHS[name]} />
  </svg>
);
