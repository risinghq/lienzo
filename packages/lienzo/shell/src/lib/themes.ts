import type { PageTheme } from "../../../src/protocol.ts";
import { themeLabel } from "./token-names.ts";

type Mark = { attribute: string; value: string } | { className: string };

const MARK = /\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]|\.([\w-]+)/g;

const plain = (theme: string) => theme.replace(/:not\([^)]*\)/g, "");

// The theme of a frame that a stylesheet's theme, as `.dark`, belongs to. A
// project may write one theme in several ways, for the page's own switch and
// for the system's scheme, and all of them are `dark`.
export function choiceOf(theme: string): string | undefined {
  const scheme = /\b(dark|light)\b/i.exec(plain(theme))?.[1]?.toLowerCase();

  return scheme ?? (marksOf(theme).length > 0 ? themeLabel(theme) : undefined);
}

// What the first selector of the theme that names a class or an attribute asks
// of the root.
function marksOf(theme: string): Mark[] {
  const selectors = plain(theme.replace(/@\w+ (\([^)]*\)|not print|[\w-]+)/g, "")).split(",");

  for (const selector of selectors) {
    const marks = [...selector.matchAll(MARK)].map(([, attribute, value, className]): Mark =>
      attribute ? { attribute, value: value ?? "" } : { className: className! },
    );
    if (marks.length > 0) return marks;
  }

  return [];
}

const isScheme = (name: string | undefined) => name === "light" || name === "dark";

// The themes a frame can show, from those the stylesheets hold. Every page can
// be asked for the system's light and dark.
export const choicesOf = (themes: string[]): string[] => [
  ...new Set(["light", "dark", ...themes.flatMap((theme) => choiceOf(theme) ?? [])]),
];

export function pageTheme(name: string, themes: string[]): PageTheme {
  const attributes: PageTheme["attributes"] = {};
  const classes: PageTheme["classes"] = {};

  // Light turns off what dark turns on, and the other way round.
  if (isScheme(name)) {
    const other = themes.filter((theme) => isScheme(choiceOf(theme)) && choiceOf(theme) !== name);
    for (const mark of other.flatMap(marksOf)) {
      if ("className" in mark) classes[mark.className] = false;
      else attributes[mark.attribute] = /^(light|dark)$/.test(mark.value) ? name : null;
    }
  }
  for (const mark of themes.filter((theme) => choiceOf(theme) === name).flatMap(marksOf)) {
    if ("className" in mark) classes[mark.className] = true;
    else attributes[mark.attribute] = mark.value;
  }

  return { name, ...(isScheme(name) && { scheme: name as "light" | "dark" }), attributes, classes };
}
