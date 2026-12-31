import path from "node:path";
import { astro } from "./astro/astro.ts";
import type { MemberName } from "./estree.ts";
import { held } from "./held.ts";
import type { ImageTag } from "./image-tag.ts";
import { jsx } from "./jsx/jsx.ts";
import { offsetOf, type Location } from "./location.ts";
import type { Named, Piece } from "./pieces.ts";
import { refuse, type Refusal } from "./refusal.ts";
import type { Region } from "./region.ts";
import type { Single } from "./single.ts";
import { svelte } from "./svelte/svelte.ts";
import { tagOf } from "./tag.ts";
import { vue } from "./vue/vue.ts";

// The attribute that holds an element's classes. React writes `className`;
// Solid, Svelte and HTML write `class`.
export type ClassAttribute = "className" | "class";

// A value the source states outright, and the offsets of the span a new value
// overwrites. For a class list the span holds the quotes or braces too.
export type Stated = { ok: true; value: string; start: number; end: number };

// A class list the source states, and the span of its whole attribute, which
// an empty list removes.
export type Listed = Stated & {
  attribute: { start: number; end: number };
  strings?: Span[];
};

// A string literal and its offsets, quotes included. A class helper such as
// `cn("a", cond && "b")` lends its string arguments as spans.
export type Span = { start: number; end: number; value: string };

// An element with no class attribute, the offset where one goes, and the
// attribute's name.
export type Absent = { ok: true; value: ""; insert: number; name: ClassAttribute };

// A class attribute that names one member of one object, `styles.card`.
// `from` is what the file imports that object from, when it is a default
// import.
export type Member = { ok: true; object: string; property: string; from?: string };

// The element whose opening tag starts at a location.
export type Tag = {
  ok: true;

  // The tag as the source writes it: `button`, `Card`, `Menu.Item`.
  name: string;

  // Whether it draws one `<img>`: that tag, or a framework's component for it.
  image: boolean;

  // The text between the tags, whitespace included.
  text: Stated | Refusal;

  classes(attribute: ClassAttribute): Listed | Absent | Refusal;
  member(attribute: ClassAttribute): Member | Refusal;
};

export type Attribute = {
  name: string;

  // Offsets of the whole attribute, from its name to the end of its value.
  start: number;
  end: number;

  // Offsets of the value, quotes or braces included. Absent for `<a disabled>`.
  // `literal` is the value when the source states all of it; `member` is set
  // when the value is one expression like `{styles.card}`.
  value?: {
    start: number;
    end: number;
    literal?: string;
    member?: MemberName;
    strings?: Span[];
  };
};

// One element as a language reads it.
export type Element = {
  name: string;

  // Offset of `<`, of the end of the tag name, and after the element's last
  // character: its closing tag, or the opening tag when it has none.
  start: number;
  nameEnd: number;
  end: number;

  // Offset after the last attribute of a JSX tag, where one more goes.
  attributesEnd?: number;

  // The list of nodes the element stands in,shared by its siblings: an
  // element's or a fragment's children, a block's, or the template's top
  // level. Absent where the code holds the element as one value, as in
  // `{ok && <b />}` or `return <main />`, where a sibling breaks the code.
  container?: number;

  // A Vue element with `v-if`, which starts a chain, or with `v-else-if` or
  // `v-else`, which follows one. The template fixes its place.
  chain?: "first" | "next";

  // The region the element stands in, every variable it names, those of what
  // it holds included, and the names its own code binds among them.
  region?: Region;
  reads(): Set<string>;
  binds(): Set<string>;

  // The region of its children, when a directive of the element starts one.
  inside?: Region;
  // An element the browser draws, as opposed to a component or a tag the
  // framework consumes.
  host: boolean;

  // Set for a framework's image component, which draws one `<img>`.
  image?: ImageTag;

  attributes: Attribute[];
  spread: boolean;

  // The span between the tags when it holds nothing but text. Absent for a
  // tag with no closing tag and for children that are elements, expressions
  // or blocks.
  text?: { start: number; end: number };

  // The text it holds outside other elements: between tags, and the strings
  // its expressions can give. `keys` is every name those expressions read.
  pieces: Piece[];
  keys(): Set<string>;
};

// A component's style block: its text, the offset in the file where that text
// starts, and the language its `lang` attribute names, when it has one.
export type StyleBlock = { start: number; css: string; lang?: string };

// A template language: the files it reads and how it reads them. The stamp
// and the answers of `tagAt` are built from what it reads.
export type Language = {
  extensions: string[];

  // The attribute every file of the language writes classes in. JSX leaves
  // it to the project: React writes `className`, Solid `class`.
  classAttribute?: ClassAttribute;

  // Every element of the file, in source order. Throws on a syntax error.
  elements(file: string, source: string): Element[];

  // What each default import of the file names. Throws on a syntax error.
  defaultImports(file: string, source: string): Map<string, string>;

  // The strings its scripts name. Throws on a syntax error.
  strings(file: string, source: string): Named[];

  // The file as one component. Absent for a language whose files export their
  // components by name. Throws on a syntax error.
  single?(file: string, source: string): Single;

  // The style blocks the compiler serves as the component's CSS, in source
  // order. Absent for a language whose files hold none. Throws on a syntax
  // error.
  styles?(file: string, source: string): StyleBlock[];
};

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
