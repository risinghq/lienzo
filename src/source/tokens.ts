import MagicString from "magic-string";
import postcss, {
  type AtRule,
  type Container,
  type Declaration,
  type Document,
  type Rule,
} from "postcss";
import type { Patch } from "./patch.ts";

// A design token: a custom property a stylesheet declares for the whole
// project. `start` and `end` are the offsets of its value.
export type Token = { name: string; value: string; start: number; end: number };

const CONDITIONS = ["media", "supports", "container"];

// A `:root` rule inside `@media` overrides a token for some screens. The
// token is the declaration that holds everywhere.
function conditional(node: Container | Document | undefined): boolean {
  if (!node || node.type === "root" || node.type === "document") return false;
  if (node.type === "atrule" && CONDITIONS.includes((node as AtRule).name)) return true;

  return conditional(node.parent);
}

// Tailwind reads tokens from `@theme`; plain CSS declares them on `:root`.
// A variable set under any other selector belongs to that selector.
function projectWide(declaration: Declaration): boolean {
  const parent = declaration.parent;
  if (conditional(parent)) return false;

  if (parent?.type === "atrule") return (parent as AtRule).name === "theme";
  if (parent?.type === "rule") return (parent as Rule).selectors.includes(":root");

  return false;
}

function tokenOf(declaration: Declaration): Token {
  const raw = declaration.raws.value?.raw ?? declaration.value;
  const value = raw.trimEnd();

  const opening = declaration.source!.start!.offset;
  const start = opening + declaration.prop.length + (declaration.raws.between ?? ":").length;

  return { name: declaration.prop, value, start, end: start + value.length };
}

// Every token in a stylesheet, in source order. Throws when the CSS does not
// parse, with the line that failed.
export function tokens(file: string, source: string): Token[] {
  const found: Token[] = [];

  postcss.parse(source, { from: file }).walkDecls((declaration) => {
    // `--color-*: initial` clears a namespace. It is not a token.
    const named = declaration.prop.startsWith("--") && !declaration.prop.includes("*");

    if (named && projectWide(declaration)) found.push(tokenOf(declaration));
  });

  return found;
}

// Replaces the value of the one declaration of a token.
export function patchToken(file: string, source: string, name: string, value: string): Patch {
  const held = tokens(file, source).filter((token) => token.name === name);

  if (held.length === 0) return { ok: false, reason: `${file} declares no token ${name}` };
  if (held.length > 1) {
    return { ok: false, reason: `${file} declares ${name} ${held.length} times` };
  }

  const next = value.trim();
  if (!next || /[;{}]/.test(next)) {
    return { ok: false, reason: `"${value}" cannot be a token value` };
  }

  const out = new MagicString(source);
  out.overwrite(held[0]!.start, held[0]!.end, next);

  return { ok: true, code: out.toString() };
}
