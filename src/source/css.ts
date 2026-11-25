import postcss, { type AtRule, type Container, type Declaration, type Document } from "postcss";

// The value of a declaration as the stylesheet states it, and its offsets.
export type Value = { value: string; start: number; end: number };

const CONDITIONS = ["media", "supports", "container"];

// Throws when the CSS does not parse, with the line that failed.
export function parseCss(file: string, source: string) {
  return postcss.parse(source, { from: file });
}

// Inside `@media`, `@supports` or `@container`: a declaration there holds for
// some screens only.
export function conditional(node: Container | Document | undefined): boolean {
  if (!node || node.type === "root" || node.type === "document") return false;
  if (node.type === "atrule" && CONDITIONS.includes((node as AtRule).name)) return true;

  return conditional(node.parent);
}

// Everything between the colon and the `;` or the end of the rule, with
// `!important`: a new value replaces the flag too, so it is never doubled. The
// space before `;` stays outside the span.
export function valueOf(declaration: Declaration): Value {
  const source = declaration.source!.input.css;
  const opening = declaration.source!.start!.offset;
  const start = opening + declaration.prop.length + (declaration.raws.between ?? ":").length;
  const close = declaration.source!.end!.offset;
  const value = source.slice(start, close).replace(/;$/, "").trimEnd();

  return { value, start, end: start + value.length };
}

// The value, trimmed, when it can stand as one declaration's value. A `;`,
// brace, open comment, string or bracket would spill into the rest of the
// stylesheet.
export function cleanValue(value: string): string | undefined {
  const next = value.trim();
  if (!next || /[;{}]/.test(next)) return undefined;

  try {
    const parsed = postcss.parse(`a{b:${next}}`).first as Container | undefined;
    return parsed?.nodes?.length === 1 && parsed.first?.type === "decl" ? next : undefined;
  } catch {
    return undefined;
  }
}
