import MagicString from "magic-string";
import type { AtRule, Container, Declaration, Document, Rule } from "postcss";
import { cleanValue, parseCss, valueOf, type Value } from "./css.ts";
import type { Patch } from "./patch.ts";

// A design token: a custom property a stylesheet declares for the whole
// project. `theme` says when the value holds, as the stylesheet writes it, and
// is absent for the value that holds without a theme. `start` and `end` are the
// offsets of the value.
export type Token = Value & { name: string; theme?: string };

const QUALIFIERS = ["media", "supports", "container", "variant"];
const EVERY_SCREEN = /^@media (screen|not print)$/;
const SCHEME = /^@media \(prefers-(color-scheme|contrast): ?[\w-]+\)$/;
const THEMED = /\b(dark|light|theme|mode|scheme|contrast)\b/i;

// `:root` or `html` with a class, an attribute or `:not()` on it.
const ON_ROOT = /^(:root|html)([.[]|:not\()[^\s>+~]*$/;
const ONE_NAME = /^(\.[\w-]+|\[[^\]\s]+\])$/;

const namesTheme = (selector: string) =>
  ON_ROOT.test(selector) || (ONE_NAME.test(selector) && THEMED.test(selector));

const isScheme = (condition: string) =>
  SCHEME.test(condition) || (condition.startsWith("@variant ") && THEMED.test(condition));

function around(node: Container | Document | undefined): Container[] {
  return !node || node.type === "root" || node.type === "document"
    ? []
    : [...around(node.parent), node as Container];
}

// Where a declaration sets its variable: for the whole project, for a theme of
// it, or, as `undefined`, for less. Tailwind reads tokens from `@theme`, and
// plain CSS declares them on `:root`. A variable under any other selector
// belongs to that selector, and one under a screen's width to those screens.
function settingOf(declaration: Declaration): { theme?: string } | undefined {
  const parents = around(declaration.parent);
  const rules = parents.filter((node): node is Rule => node.type === "rule");
  const atRules = parents.filter((node): node is AtRule => node.type === "atrule");
  const conditions = atRules
    .filter(({ name }) => QUALIFIERS.includes(name))
    .map(({ name, params }) => `@${name} ${params}`);

  const [rule, ...nested] = rules;
  if (nested.length > 0) return undefined;
  const wide = rule
    ? rule.selectors.includes(":root")
    : atRules.length > 0 && atRules.at(-1)!.name === "theme";

  if (conditions.length === 0 && wide) return {};
  if (!rule || !conditions.every((one) => isScheme(one) || EVERY_SCREEN.test(one))) {
    return undefined;
  }
  if (!wide && !rule.selectors.some(namesTheme)) return undefined;
  if (wide && !conditions.some(isScheme)) return undefined;

  return { theme: [...conditions, ...(wide ? [] : [rule.selectors.join(", ")])].join(" ") };
}

// Every token in a stylesheet, in source order. Throws when the CSS does not
// parse, with the line that failed.
export function tokens(file: string, source: string): Token[] {
  const found: Token[] = [];

  parseCss(file, source).walkDecls((declaration) => {
    // `--color-*: initial` clears a namespace. It is not a token.
    const named = declaration.prop.startsWith("--") && !declaration.prop.includes("*");

    const setting = named && settingOf(declaration);
    if (setting) found.push({ name: declaration.prop, ...setting, ...valueOf(declaration) });
  });

  return found;
}

// Declares a token after the last one the stylesheet gives the theme.
function addToken(file: string, source: string, name: string, value: string, theme: string): Patch {
  let last: Declaration | undefined;
  parseCss(file, source).walkDecls(/^--/, (declaration) => {
    if (settingOf(declaration)?.theme === theme) last = declaration;
  });
  if (!last) return { ok: false, reason: `${file} sets no token for ${theme}` };

  const end = last.source!.end!.offset;
  const before = /^\s*/.exec(last.raws.before ?? "")![0].replace(/^(\s*\n)(?=[^\n]*$)/, "\n");
  const out = new MagicString(source);
  out.appendLeft(end, `${source[end - 1] === ";" ? "" : ";"}${before || " "}${name}: ${value};`);

  return { ok: true, code: out.toString() };
}

// Replaces the value of the one declaration of a token, for a theme when one is
// given. A theme that gives the token no value gets one.
export function patchToken(
  file: string,
  source: string,
  name: string,
  value: string,
  theme?: string,
): Patch {
  const held = tokens(file, source).filter((token) => token.name === name && token.theme === theme);
  const token = theme === undefined ? name : `${name} for ${theme}`;
  if (held.length > 1) {
    return { ok: false, reason: `${file} declares ${token} ${held.length} times` };
  }

  const next = cleanValue(value);
  if (next === undefined) return { ok: false, reason: `"${value}" cannot be a token value` };
  if (held.length === 0) {
    return theme === undefined
      ? { ok: false, reason: `${file} declares no token ${name}` }
      : addToken(file, source, name, next, theme);
  }

  const out = new MagicString(source);
  out.overwrite(held[0]!.start, held[0]!.end, next);

  return { ok: true, code: out.toString() };
}
