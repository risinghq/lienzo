import { htmlTagNames } from "html-tag-names";
import { elementAt, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { childAt, foreignAt, linesOf, reindent, slotInside, unitOf } from "./structure.ts";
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

// Why lienzo does not write `name` next to the element, or inside it when
// `inside` is set, if it does not.
function unwritable(
  name: string,
  element: Element,
  elements: Element[],
  inside: boolean,
): Refusal | undefined {
  if (!WRITABLE.has(name)) return refuse(`"${name}" is not an HTML tag the page draws`);

  const foreign = foreignAt(element, elements, inside);
  if (foreign) {
    return refuse(`the new tag would be in an <${foreign.name}>, whose children are not HTML`);
  }

  return undefined;
}

function blank(name: string): string {
  return VOID.has(name) ? `<${name} />` : `<${name}></${name}>`;
}

// Puts the element in a new `name` element, which is selected. An element on
// lines of its own gets the tags on lines of their own and moves in one
// indent. Where its text cannot take a new indent, the tags go on its lines.
export function wrapElement(source: string, at: Location, name: string): Patch {
  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const wrong = unwritable(name, element, elements, false);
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

// Adds an empty `name` element next to the element, or as its last child,
// and selects it.
export function insertElement(source: string, at: Location, name: string, spot: Spot): Patch {
  if (spot === "inside") return insertInside(source, at, name);

  const found = childAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const wrong = unwritable(name, element, elements, false);
  if (wrong) return wrong;

  const fresh = blank(name);
  const lines = linesOf(source, element);
  const gap = lines ? `\n${lines.indent}` : "";

  if (spot === "before") {
    return {
      ok: true,
      code: source.slice(0, element.start) + fresh + gap + source.slice(element.start),
      select: element.start,
    };
  }

  return {
    ok: true,
    code: source.slice(0, element.end) + gap + fresh + source.slice(element.end),
    select: element.end + gap.length,
  };
}

function insertInside(source: string, at: Location, name: string): Patch {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const slot = slotInside(source, element, false);
  if (!slot.ok) return slot;

  const wrong = unwritable(name, element, elements, true);
  if (wrong) return wrong;

  return {
    ok: true,
    code: source.slice(0, slot.at) + slot.before + blank(name) + slot.after + source.slice(slot.at),
    select: slot.at + slot.before.length,
  };
}
