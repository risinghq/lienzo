import { htmlTagNames } from "html-tag-names";
import { elementAt, languageOf, type Element } from "./language.ts";
import { positionsIn, type Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import {
  childAt,
  closed,
  fixedIn,
  foreignAt,
  linesOf,
  reindent,
  slotInside,
  unitOf,
} from "./structure.ts";
import { VOID } from "./tag.ts";

// Tags whose content the page does not draw as HTML: the document's frame,
// scripts and styles, templates, and the roots of SVG and MathML.
const UNDRAWN = new Set([
  "base",
  "body",
  "head",
  "html",
  "link",
  "math",
  "meta",
  "noscript",
  "script",
  "slot",
  "style",
  "svg",
  "template",
  "title",
]);

const WRITABLE = new Set(htmlTagNames.filter((name) => !UNDRAWN.has(name)));

const unwritable = (name: string): Refusal | undefined =>
  WRITABLE.has(name) ? undefined : refuse(`"${name}" is not an HTML tag the page draws`);

// Why the page would not draw a new tag next to the element, or inside it when
// `inside` is set, if it would not.
function undrawnAt(element: Element, elements: Element[], inside: boolean): Refusal | undefined {
  const foreign = foreignAt(element, elements, inside);
  if (!foreign) return undefined;

  return refuse(`the new tag would be in an <${foreign.name}>, whose children are not HTML`);
}

// Characters that JSX or a template would read as code.
const MARKUP = /[<>{}&]/;

function tagOf(name: string, text: string): string | Refusal {
  const wrong = unwritable(name);
  if (wrong) return wrong;
  if (MARKUP.test(text)) return refuse("the text of a new element cannot hold <, >, {, } or &");
  if (!VOID.has(name)) return `<${name}>${text}</${name}>`;

  return text ? refuse(`<${name}> has no content, so it takes no text`) : `<${name} />`;
}

// Puts the element in a new `name` element, which is selected. An element on
// lines of its own gets the tags on lines of their own and moves in one
// indent. Where its text cannot take a new indent, the tags go on its lines.
export function wrapElement(source: string, at: Location, name: string): Patch {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const wrong = unwritable(name) ?? undrawnAt(element, elements, false);
  if (wrong) return wrong;
  if (VOID.has(name)) return refuse(`<${name}> has no content, so it wraps nothing`);

  const text = source.slice(element.start, element.end);
  const wrap = (inner: string) => ({
    ok: true as const,
    code: source.slice(0, element.start) + inner + source.slice(element.end),
    select: element.start,
  });
  const inline = wrap(`<${name}>${text}</${name}>`);

  const lines = linesOf(source, element);
  const unit = unitOf(source);
  if (!lines || !unit) return inline;

  const inner = lines.indent + unit;
  const shifted = reindent(text, lines.indent, inner, element, elements);
  if (!shifted.ok) return inline;

  return wrap(`<${name}>\n${inner}${shifted.text}\n${lines.indent}</${name}>`);
}

export type Spot = "before" | "after" | "inside";

// Adds a `name` element that holds `text`, by default nothing, next to the
// element or as its last child, and selects it.
export function insertElement(
  source: string,
  at: Location,
  name: string,
  spot: Spot,
  text = "",
): Patch {
  const tag = tagOf(name, text);

  return typeof tag === "string" ? insertTag(source, at, tag, spot) : tag;
}

// Adds a tag written as code, and selects it.
export function insertTag(source: string, at: Location, tag: string, spot: Spot): Patch {
  if (spot === "inside") return insertInside(source, at, tag);

  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const wrong = undrawnAt(element, elements, false);
  if (wrong) return wrong;

  const lines = linesOf(source, element);
  const gap = lines ? `\n${lines.indent}` : "";

  if (spot === "before") {
    return {
      ok: true,
      code: source.slice(0, element.start) + tag + gap + source.slice(element.start),
      select: element.start,
    };
  }

  return {
    ok: true,
    code: source.slice(0, element.end) + gap + tag + source.slice(element.end),
    select: element.end + gap.length,
  };
}

function insertInside(source: string, at: Location, tag: string): Patch {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const slot = slotInside(source, element, false);
  if (!slot.ok) return slot;

  const wrong = undrawnAt(element, elements, true);
  if (wrong) return wrong;

  return {
    ok: true,
    code: source.slice(0, slot.at) + slot.before + tag + slot.after + source.slice(slot.at),
    select: slot.at + slot.before.length,
  };
}

// The elements of a file that a new element can go next to, and those it can
// go inside.
export function openingsOf(
  file: string,
  source: string,
): { ok: true; beside: Location[]; inside: Location[] } | Refusal {
  const found = languageOf(file);
  if (!found.ok) return found;

  const elements = found.language.elements(file, source);
  const position = positionsIn(source);
  const locate = (element: Element) => ({ file, ...position(element.start) });
  const draws = (element: Element, inside: boolean) => !undrawnAt(element, elements, inside);

  return {
    ok: true,
    beside: elements.filter((each) => !fixedIn(each) && draws(each, false)).map(locate),
    inside: elements.filter((each) => !closed(source, each) && draws(each, true)).map(locate),
  };
}
