import type { Child, FC } from "hono/jsx";
import { Icon } from "./icons.tsx";
import * as styles from "./rows.css.ts";
import { filterRows } from "./scripts.ts";

const UNITS = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
] as const;

const spoken = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

// "2 hours ago", for a time in milliseconds or as GitHub writes it.
export function ago(time: number | string, now = Date.now()): string {
  const seconds = (now - new Date(time).getTime()) / 1000;
  const unit = UNITS.find(([, length]) => seconds >= length);

  return unit ? spoken.format(-Math.floor(seconds / unit[1]), unit[0]) : "just now";
}

export const RowText: FC<{ name: string; detail?: string; children?: Child }> = ({
  name,
  detail,
  children,
}) => (
  <span class={styles.text}>
    <span class={styles.name}>
      <span title={name}>{name}</span>
      {children}
    </span>
    {detail ? <span class={styles.detail}>{detail}</span> : null}
  </span>
);

const FILTER =
  'document.querySelector("[data-filter]"), document.querySelectorAll("[data-name]"), document.querySelector("[data-none]")';

type Filtered = {
  // What the list holds, as in "Find a branch".
  of: string;
  search?: string;

  // Whether the page lists every row, so the server has no more to find.
  isWhole?: boolean;
  children?: Child;
};

// A sheet of rows with a field that narrows them. One of these fits on a page.
export const FilteredSheet: FC<Filtered> = ({ of, search = "", isWhole = true, children }) => (
  <div class={styles.sheet}>
    <form class={styles.filter} role="search">
      <Icon name="search" />
      <input
        class={styles.field}
        type="search"
        name="q"
        value={search}
        placeholder={`Find a ${of}`}
        aria-label={`Find a ${of}`}
        autocomplete="off"
        spellcheck={false}
        data-filter=""
      />
    </form>
    {children}
    <p class={styles.empty} role="status" data-none="" hidden>
      No {of} has this in its name.
    </p>
    <script
      dangerouslySetInnerHTML={{ __html: `(${filterRows})(${FILTER}, ${String(isWhole)})` }}
    />
  </div>
);
