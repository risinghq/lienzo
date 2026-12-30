import postcss, { type Container, type Declaration } from "postcss";
import { held } from "./held.ts";

// The value of a declaration as the stylesheet states it, and its offsets.
export type Value = { value: string; start: number; end: number };

// The tree of a stylesheet, for reading only: callers share it. Throws when the
// CSS does not parse, with the line that failed.
export const parseCss = held((file, source) => postcss.parse(source, { from: file }));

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
