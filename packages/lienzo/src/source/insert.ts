import { htmlTagNames } from "html-tag-names";
import { elementAt, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { childAt, linesOf, reindent } from "./structure.ts";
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

// Their children are SVG or MathML, where an HTML tag draws nothing.
const FOREIGN = new Set(["svg", "math"]);

// Why lienzo does not write `name` next to the element, or inside it when
// `inside` is set, if it does not.
function unwritable(
  name: string,
  element: Element,
  elements: Element[],
  inside: boolean,
): Refusal | undefined {
  if (!WRITABLE.has(name)) return refuse(`"${name}" is not an HTML tag the page draws`);

  const holds = (each: Element) =>
    each.start <= element.start &&
    element.end <= each.end &&
    (inside || each.start < element.start);
  const foreign = elements.find((each) => FOREIGN.has(each.name) && holds(each));
  if (foreign) {
    return refuse(`the new tag would be in an <${foreign.name}>, whose children are not HTML`);
  }

  return undefined;
}

// The step the file indents a child by: the smallest rise from one line to
// the next. Comment lines that start with `*` align to their opener instead.
function unitOf(source: string): string | undefined {
  let unit: string | undefined;
  let last = "";

  for (const line of source.split("\n")) {
    const trimmed = line.trimStart();
    if (!trimmed || trimmed.startsWith("*")) continue;

    const indent = line.slice(0, line.length - trimmed.length);
    if (indent.length > last.length && indent.startsWith(last)) {
      const rise = indent.slice(last.length);
      if (!unit || rise.length < unit.length) unit = rise;
    }
    last = indent;
  }

  return unit;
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

// Offset of the element's closing tag, when it has one.
function closingOf(source: string, element: Element): number | undefined {
  const close = source.lastIndexOf("</", element.end - 1);
  if (close <= element.start || source[element.end - 1] !== ">") return undefined;

  return source.slice(close + 2, element.end - 1).trim() === element.name ? close : undefined;
}

// A closing tag on its own line gets the new child on a line before it, one
// indent in. Otherwise the child goes right before the closing tag.
function insertInside(source: string, at: Location, name: string): Patch {
  const found = elementAt(source, at);
  if (!found.ok) return found;

  const { element, elements } = found;
  const tag = `<${element.name}>`;
  if (!element.host) {
    return refuse(`${tag} is a component, whose code decides what its children do`);
  }

  const wrong = unwritable(name, element, elements, true);
  if (wrong) return wrong;

  const close = closingOf(source, element);
  if (close === undefined) return refuse(`${tag} has no closing tag to hold a child`);

  const fresh = blank(name);
  const line = source.lastIndexOf("\n", close - 1) + 1;
  const indent = source.slice(line, close);
  const unit = unitOf(source);

  if (line > element.start && unit && /^[ \t]*$/.test(indent)) {
    const child = indent + unit;
    return {
      ok: true,
      code: source.slice(0, line) + child + fresh + "\n" + source.slice(line),
      select: line + child.length,
    };
  }

  return {
    ok: true,
    code: source.slice(0, close) + fresh + source.slice(close),
    select: close,
  };
}
