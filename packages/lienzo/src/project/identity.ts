import { digest, keysAfter, type Trace } from "../source/identity.ts";
import type { Element, Language } from "../source/language.ts";
import type { Refusal } from "../source/refusal.ts";

// The keys of the elements of each file, for every text the file has had
// lately. A text that was never seen takes its keys from the one seen last, so
// an element keeps its key whoever changed the file: a command, an agent, an
// editor or git. A text that comes back has the keys it had: a page drawn from
// it, a bundler's cache and another process all hold those.
export type Identity = {
  // The elements of a text, in source order. Throws as `keys` does.
  elements(file: string, source: string): Element[];

  // The key of each element of a text, in source order. Throws on a syntax
  // error, and for a file no language reads.
  keys(file: string, source: string): string[];

  // Says that an edit turned one text into another, before anything reads the
  // new one. `traces` is what the texts alone do not tell.
  edited(file: string, before: string, after: string, traces?: Trace[]): void;
};

// Where the keys are kept between runs, a record for each file.
export type Shelf = {
  read(name: string): string | undefined;
  write(name: string, text: string): void;
};

// Finds the language that reads a file. The caller gives it, because each parser
// takes long to load and the Next loader needs only the one of JSX.
type LanguageOf = (file: string) => { ok: true; language: Language } | Refusal;

// `texts` holds the keys by the digest of the text, the one seen last at the
// end. `latest` is that text.
type Known = { file: string; latest: string; texts: [text: string, keys: string][] };

// How many texts of one file keep their keys. An undo returns to one of them.
const TEXTS = 50;

const recordOf = (file: string) => `${digest(file)}.json`;

function keysIn(known: Known | undefined, text: string): string[] | undefined {
  const keys = known?.texts.find(([name]) => name === text)?.[1];

  return keys?.split(" ").filter(Boolean);
}

export function identity(shelf: Shelf, languageOf: LanguageOf): Identity {
  const files = new Map<string, Known>();

  function elements(file: string, source: string): Element[] {
    const found = languageOf(file);
    if (!found.ok) throw new Error(found.reason);

    return found.language.elements(file, source);
  }

  function onShelf(file: string): Known | undefined {
    try {
      const known = JSON.parse(shelf.read(recordOf(file)) ?? "null") as Known | null;

      return known?.file === file ? known : undefined;
    } catch {
      return undefined;
    }
  }

  // The record on the shelf, which another process, such as the CLI, may have
  // written since this one read it.
  const newest = (file: string) => onShelf(file) ?? files.get(file);

  // Keeps the keys of a text, which becomes the one seen last.
  function see(file: string, source: string, keys: string[]): string[] {
    const text = digest(source);
    const others = (newest(file)?.texts ?? []).filter(([name]) => name !== text);
    const seen: Known["texts"][number] = [text, keys.join(" ")];
    const known = { file, latest: source, texts: [...others, seen].slice(-TEXTS) };

    files.set(file, known);
    shelf.write(recordOf(file), JSON.stringify(known));

    return keys;
  }

  function keys(file: string, source: string): string[] {
    const held = files.get(file);
    const text = digest(source);
    if (held?.latest === source) return keysIn(held, text)!;

    const kept = newest(file);
    const known = keysIn(kept, text);
    if (known && kept!.latest !== source) return see(file, source, known);
    if (known) {
      files.set(file, kept!);
      return known;
    }

    const before = kept && {
      source: kept.latest,
      elements: elements(file, kept.latest),
      keys: keysIn(kept, digest(kept.latest))!,
    };

    return see(file, source, keysAfter(before, { source, elements: elements(file, source) }));
  }

  function edited(file: string, before: string, after: string, traces?: Trace[]): void {
    if (!languageOf(file).ok) return;

    const old = { source: before, elements: elements(file, before), keys: keys(file, before) };
    const known = keysIn(newest(file), digest(after));

    see(
      file,
      after,
      known ?? keysAfter(old, { source: after, elements: elements(file, after) }, traces),
    );
  }

  return { elements, keys, edited };
}
