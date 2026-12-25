import path from "node:path";
import { elementAt, type Element } from "./language.ts";
import { positionsIn, type Location } from "./location.ts";
import type { Refusal } from "./refusal.ts";

// Lines of a file, both counted from 1 and both included.
export type Range = { first: number; last: number };

// A class an element names. `sheet` is the stylesheet it comes from when the
// source reads it from an import, as `styles.card`.
export type NamedClass = { name: string; sheet?: string };

export type Around = {
  ok: true;
  range: Range | undefined;
  // The classes of the element, and those of what is around it: of what it
  // holds, then of its parent and all that this holds, and so on outwards.
  own: NamedClass[];
  classes: NamedClass[];
};

// How many lines before and after an element to show, the first that fits.
const CONTEXTS = [
  { before: 40, after: 20 },
  { before: 10, after: 5 },
  { before: 0, after: 0 },
];
const MOST_CHARACTERS = 8_000;

export function textOf(source: string, { first, last }: Range): string {
  return source
    .split("\n")
    .slice(first - 1, last)
    .join("\n");
}

function rangeAround(source: string, element: Range): Range | undefined {
  const count = source.trimEnd().split("\n").length;

  return CONTEXTS.map(({ before, after }) => ({
    first: Math.max(1, element.first - before),
    last: Math.min(count, element.last + after),
  })).find((range) => textOf(source, range).length <= MOST_CHARACTERS);
}

// `styles.card` or `styles["card"]`.
const MEMBER = /\b([\w$]+)(?:\.([\w$]+)|\[["']([^"']+)["']\])/g;

function classesOf(
  source: string,
  file: string,
  { attributes }: Element,
  imports: Map<string, string>,
): NamedClass[] {
  const value = attributes.find(({ name }) => name === "class" || name === "className")?.value;
  if (!value) return [];

  const members: NamedClass[] = [];
  for (const [, object, dotted, quoted] of source.slice(value.start, value.end).matchAll(MEMBER)) {
    const from = imports.get(object!);
    if (!from?.startsWith(".") || !from.endsWith(".css")) continue;
    members.push({
      name: (dotted ?? quoted)!,
      sheet: path.posix.join(path.posix.dirname(file), from),
    });
  }

  const stated = [value.literal ?? "", ...(value.strings ?? []).map((span) => span.value)];
  const plain = stated.flatMap((list) => list.split(/\s+/)).filter(Boolean);

  return [...members, ...plain.map((name) => ({ name }))];
}

// The lines around an element and the classes a person would look up to change
// it. Throws on a syntax error.
export function around(source: string, at: Location): Around | Refusal {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element, elements, language } = found;
  const position = positionsIn(source);
  const linesOf = ({ start, end }: Element): Range => ({
    first: position(start).line,
    last: position(end).line,
  });
  const range = rangeAround(source, linesOf(element));

  const isIn = (inner: Element, outer: Element) =>
    inner.start >= outer.start && inner.end <= outer.end;
  const isShown = ({ start }: Element) => {
    const { line } = position(start);
    return range !== undefined && line >= range.first && line <= range.last;
  };

  // The element and all that hold it. One that few of them lack is close by.
  const line = elements.filter((each) => isIn(element, each));
  const stepsTo = (each: Element) => line.filter((holder) => !isIn(each, holder)).length;
  const near = elements
    .filter((each) => isIn(each, element) || isIn(element, each) || isShown(each))
    .map((each) => ({ each, steps: stepsTo(each) }))
    .sort((a, b) => a.steps - b.steps)
    .map(({ each }) => each);

  const imports = language.defaultImports(at.file, source);
  const named = (each: Element) => classesOf(source, at.file, each, imports);

  return {
    ok: true,
    range,
    own: named(element),
    classes: near.flatMap(named),
  };
}

// Ranges in order, with those that touch or leave one line between them joined.
export function joined(ranges: Range[]): Range[] {
  const found: Range[] = [];

  for (const { first, last } of ranges.toSorted((a, b) => a.first - b.first)) {
    const before = found.at(-1);
    if (before && first <= before.last + 2) before.last = Math.max(before.last, last);
    else found.push({ first, last });
  }

  return found;
}
