import { htmlTagNames } from "html-tag-names";
import { elementAt, languageOf, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import { refuse, type Refusal } from "./refusal.ts";
import type { Spot } from "./insert.ts";
import {
  childAt,
  foreignAt,
  FRAME,
  indentOf,
  linesOf,
  reindent,
  slotBeside,
  slotInside,
  type Slot,
} from "./structure.ts";

// Text a new indent would change: a template literal, and what the page shows
// as written.
const VERBATIM = /`|<(?:pre|textarea)[\s>]/;

// The code of the elements at the locations, in the file's order. One inside
// another comes with it.
export function codeOf(source: string, places: Location[]): { ok: true; code: string } | Refusal {
  const found = places.map((at) => elementAt(source, at));
  const lost = found.find((one) => !one.ok);
  if (lost && !lost.ok) return lost;

  const chosen = found.flatMap((one) => (one.ok ? one : []));
  const outer = chosen.filter(
    ({ element }) =>
      !chosen.some((one) => one.element.start < element.start && one.element.end >= element.end),
  );
  const codes = outer
    .toSorted((one, other) => one.element.start - other.element.start)
    .map(({ element, elements }) => dedentedCode(source, element, elements));

  return { ok: true, code: codes.join("\n") };
}

// An element's code at no indent. Where a new indent would change what the code
// says, it stays as written.
function dedentedCode(source: string, element: Element, elements: Element[]): string {
  const code = source.slice(element.start, element.end);
  if (VERBATIM.test(code)) return code;

  const indent = linesOf(source, element)?.indent ?? indentOf(source, element.start);
  const dedented = reindent(code, indent, "", element, elements);

  return dedented.ok ? dedented.text : code;
}

function indented(code: string, indent: string): string {
  if (VERBATIM.test(code)) return code;

  return code.replace(/\n(?=[^\n])/g, `\n${indent}`);
}

function slotAt(source: string, at: Location, spot: Spot): Slot | Refusal {
  if (spot !== "inside") {
    const found = childAt(source, at);

    return found.ok ? slotBeside(source, found.element, spot) : found;
  }
  const found = elementAt(source, at);

  return found.ok ? slotInside(source, found.element, true) : found;
}

// The elements that fill a span with nothing but blanks between them.
function fillersOf(source: string, elements: Element[], start: number, end: number) {
  const found: Element[] = [];
  let at = start;

  for (const element of elements) {
    if (element.start < at || element.start >= end) continue;
    if (element.end > end || source.slice(at, element.start).trim()) return undefined;
    found.push(element);
    at = element.end;
  }

  return found.length > 0 && !source.slice(at, end).trim() ? found : undefined;
}

const HTML = new Set(htmlTagNames);
const FOREIGN = new Set(["svg", "math"]);

// Tags that both HTML and SVG have.
const SHARED = new Set(["a", "image", "script", "style", "title"]);

// Why the page would not draw the element where it was put, if it would not.
function undrawn(element: Element, elements: Element[]): Refusal | undefined {
  const { name, host } = element;
  if (FRAME.has(name)) return refuse(`a page has one <${name}>, in a fixed place`);
  if (!host || name.includes("-")) return undefined;

  const foreign = foreignAt(element, elements, false);
  if (foreign && HTML.has(name) && !SHARED.has(name) && !FOREIGN.has(name)) {
    return refuse(`<${name}> would be in an <${foreign.name}>, whose children are not HTML`);
  }
  if (!foreign && !HTML.has(name) && !FOREIGN.has(name)) {
    return refuse(`<${name}> draws only in the <svg> or <math> it is part of`);
  }

  return undefined;
}

// The elements put in a file, and every element of the file they are in now.
export type Pasted = { ok: true; code: string; select: number; added: Element[]; all: Element[] };

// Puts the code of one or more elements next to the element or inside it, as
// its last children.
export function pasteCode(
  source: string,
  at: Location,
  code: string,
  spot: Spot,
): Pasted | Refusal {
  const slot = slotAt(source, at, spot);
  if (!slot.ok) return slot;

  const text = indented(code.trim(), slot.indent ?? indentOf(source, slot.at));
  const start = slot.at + slot.before.length;
  const pasted = source.slice(0, slot.at) + slot.before + text + slot.after + source.slice(slot.at);

  const all = elementsIn(at.file, pasted);
  const added = all && fillersOf(pasted, all, start, start + text.length);
  if (!all || !added) return refuse("what was copied is not one or more whole elements");

  const loose = added.find(({ chain }, index) => chain === "next" && !added[index - 1]?.chain);
  if (loose) return refuse(`<${loose.name}> follows a v-if that was not copied with it`);

  const wrong = added.flatMap((element) => undrawn(element, all) ?? [])[0];

  return wrong ?? { ok: true, code: pasted, select: start, added, all };
}

// Nothing for code the language cannot read.
function elementsIn(file: string, source: string): Element[] | undefined {
  const found = languageOf(file);
  if (!found.ok) return undefined;

  try {
    return found.language.elements(file, source);
  } catch {
    return undefined;
  }
}
