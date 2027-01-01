import path from "node:path";
import { astro } from "./astro/astro.ts";
import type { Element, Language, Tag } from "./element.ts";
import { held } from "./held.ts";
import { jsx } from "./jsx/jsx.ts";
import { offsetOf, type Location } from "./location.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { svelte } from "./svelte/svelte.ts";
import { tagOf } from "./tag.ts";
import { vue } from "./vue/vue.ts";

// The languages import what they read from `element.ts`, and the rest of lienzo
// from here.
export type {
  Absent,
  Attribute,
  ClassAttribute,
  Element,
  Language,
  Listed,
  Member,
  Span,
  Stated,
  StyleBlock,
  Tag,
} from "./element.ts";

// A click asks for the elements of a file several times, and an edit for those
// before and after it.
const languages: Language[] = [jsx, svelte, vue, astro].map((language) => ({
  ...language,
  elements: held(language.elements),
}));

// The extensions of the files that hold elements.
export const TEMPLATES = languages.flatMap(({ extensions }) => extensions);

export function languageOf(file: string): { ok: true; language: Language } | Refusal {
  const extension = path.extname(file);
  const language = languages.find((candidate) => candidate.extensions.includes(extension));

  if (!language) {
    const files = extension ? `${extension} files` : "a file without an extension";
    return refuse(`no language reads ${files}`);
  }

  return { ok: true, language };
}

type Found = { ok: true; language: Language; element: Element; elements: Element[] };

// The element whose opening tag starts at the location, among every element
// of its file. Throws on a syntax error.
export function elementAt(source: string, at: Location): Found | Refusal {
  const found = languageOf(at.file);
  if (!found.ok) return found;

  const { language } = found;
  const offset = offsetOf(source, at);
  const elements = language.elements(at.file, source);
  const element = elements.find((each) => each.start === offset);

  if (!element) return refuse(`no element starts at ${at.line}:${at.column}; the file changed`);

  return { ok: true, language, element, elements };
}

// The element whose opening tag starts at the location. Throws on a syntax
// error.
export function tagAt(source: string, at: Location): Tag | Refusal {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { language, element } = found;

  return tagOf(
    source,
    element,
    () => language.defaultImports(at.file, source),
    language.classAttribute,
  );
}
