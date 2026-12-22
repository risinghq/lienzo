import { parseCss } from "./css.ts";
import { REM } from "./rem.ts";

// A media query that holds from a width up: the width in px, and the query as
// the stylesheet states it.
export type MinWidth = { width: number; query: string };

// Where frames of a phone, a tablet and a desktop part ways, for a project
// whose stylesheets state no width of their own.
export const COMMON_WIDTHS = [640, 768, 1024, 1280];

const MIN_WIDTH =
  /^(?:(?:only )?screen and)?\((?:min-width:|width>=)(\d+(?:\.\d+)?|\.\d+)(px|r?em)\)$/;

// The width, in px, a media query holds from, when that width is all it asks
// of a screen. An em in a media query is the browser's font size, as a rem is.
export function minWidthOf(query: string): number | undefined {
  const match = MIN_WIDTH.exec(
    query
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/ ?([():]|>=) ?/g, "$1")
      .trim(),
  );
  if (!match) return undefined;

  return Number(match[1]) * (match[2] === "px" ? 1 : REM);
}

// The min-width queries a stylesheet states, in source order. One that does
// not parse states none: it must not stop an edit to another file.
export function minWidths(file: string, source: string): MinWidth[] {
  const found: MinWidth[] = [];

  try {
    parseCss(file, source).walkAtRules(/^media$/i, (rule) => {
      const width = minWidthOf(rule.params);
      if (width !== undefined) found.push({ width, query: rule.params });
    });
  } catch {
    return [];
  }

  return found;
}
