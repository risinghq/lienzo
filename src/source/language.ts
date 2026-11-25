import path from "node:path";
import type { SourceMap } from "magic-string";
import { jsx } from "./jsx/jsx.ts";
import { offsetOf, type Location } from "./location.ts";
import { refuse, type Refusal } from "./refusal.ts";

// The attribute that holds an element's classes. React writes `className`;
// Solid and HTML write `class`.
export type ClassAttribute = "className" | "class";

// A value the source states outright, and the offsets of the span a new value
// overwrites. For a class list the span holds the quotes or braces too.
export type Stated = { ok: true; value: string; start: number; end: number };

// An element with no class attribute, and the offset where one goes.
export type Absent = { ok: true; value: ""; insert: number };

// A class attribute that names one member of one object, `styles.card`.
// `from` is what the file imports that object from, when it is a default
// import.
export type Member = { ok: true; object: string; property: string; from?: string };

// The element whose opening tag starts at a location.
export type Tag = {
  ok: true;

  // The tag as the source writes it: `button`, `Card`, `Menu.Item`.
  name: string;

  // The text between the tags, whitespace included.
  text: Stated | Refusal;

  classes(attribute: ClassAttribute): Stated | Absent | Refusal;
  member(attribute: ClassAttribute): Member | Refusal;
};

export type Stamped = { code: string; map: SourceMap };

// A template language: the files it reads, how it marks a file's elements with
// their locations, and what it reads at an offset.
export type Language = {
  extensions: string[];

  // The file with `data-lz` added to each DOM element, or nothing when it has
  // none. Throws on a syntax error.
  stamp(file: string, source: string): Stamped | undefined;

  // The element whose opening tag starts at the offset. Throws on a syntax
  // error.
  tagAt(file: string, source: string, offset: number): Tag | undefined;
};

const languages: Language[] = [jsx];

export function languageOf(file: string): { ok: true; language: Language } | Refusal {
  const extension = path.extname(file);
  const language = languages.find((candidate) => candidate.extensions.includes(extension));

  if (!language) {
    const files = extension ? `${extension} files` : "a file without an extension";
    return refuse(`no language reads ${files}`);
  }

  return { ok: true, language };
}

export function tagAt(source: string, at: Location): Tag | Refusal {
  const found = languageOf(at.file);
  if (!found.ok) return found;

  const tag = found.language.tagAt(at.file, source, offsetOf(source, at));

  return tag ?? refuse(`no element starts at ${at.line}:${at.column}; the file changed`);
}
