import { htmlTagNames } from "html-tag-names";
import { elementAt, languageOf, type Element } from "./language.ts";
import type { Location } from "./location.ts";
import type { Patch } from "./patch.ts";
import { refuse, type Refusal } from "./refusal.ts";
import { rowOf, splice } from "./splice.ts";
import {
  childAt,
  childrenAt,
  closed,
  cutsOf,
  fixedIn,
  foreignAt,
  gapOf,
  linesOf,
  misplaced,
  slotInside,
  textsAt,
  unitOf,
  type Places,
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

// The tags whose children these are. The page would not draw them right, or not
// at all, in any other.
const OWNERS: Record<string, string[]> = {
  li: ["ul", "ol", "menu"],
  option: ["select", "optgroup", "datalist"],
  tr: ["table", "thead", "tbody", "tfoot"],
  td: ["tr"],
  th: ["tr"],
  thead: ["table"],
  tbody: ["table"],
  tfoot: ["table"],
};

function disowned(chosen: Element[], name: string): Refusal | undefined {
  const lost = chosen.find((element) => OWNERS[element.name]?.includes(name) === false);

  return (
    lost && refuse(`an <${lost.name}> stands in a <${OWNERS[lost.name]![0]}>, not a <${name}>`)
  );
}

// Puts the elements in a new `name` element where the first of them stands, and
// selects it. `attributes` is the code after its name. Elements on lines of
// their own get the tags on lines of their own and move in one indent. Where
// their text cannot take a new indent, the tags go on its lines.
export function wrapElements(
  source: string,
  places: Location[],
  name: string,
  attributes = "",
): Patch {
  const found = childrenAt(source, places);
  if (!found.ok) return found;

  const { chosen, elements } = found;
  const [first, ...others] = chosen as [Element, ...Element[]];
  const wrong =
    unwritable(name) ??
    undrawnAt(first, elements, false) ??
    disowned(chosen, name) ??
    others.map((one) => misplaced(one, elements, first, false)).find((one) => one !== undefined);
  if (wrong) return wrong;
  if (VOID.has(name)) return refuse(`<${name}> has no content, so it wraps nothing`);

  const lines = linesOf(source, first);
  const unit = unitOf(source);
  const inner = lines && unit ? lines.indent + unit : undefined;
  const shifted = textsAt(source, found, inner);

  const isInside = inner !== undefined && shifted.ok;
  const texts = isInside ? shifted.texts : chosen.map(({ start, end }) => source.slice(start, end));
  const row = rowOf(texts, gapOf(source, first, isInside ? inner : lines?.indent));

  const opening = `<${name}${attributes}>${isInside ? `\n${inner}` : ""}`;
  const closing = `${isInside ? `\n${lines!.indent}` : ""}</${name}>`;
  const put = { start: first.start, end: first.end, text: opening + row.text + closing };
  const { code, starts } = splice(source, cutsOf(source, others), [put]);
  const wrapper = starts[0]!;

  return {
    ok: true,
    code,
    select: [wrapper],
    traces: [
      { to: wrapper },
      ...chosen.map(({ start }, index) => ({
        from: start,
        to: wrapper + opening.length + row.starts[index]!,
      })),
    ],
  };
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
      select: [element.start],
    };
  }

  return {
    ok: true,
    code: source.slice(0, element.end) + gap + tag + source.slice(element.end),
    select: [element.end + gap.length],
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
    select: [slot.at + slot.before.length],
  };
}

// The elements of a file that a new element can go next to, and those it can
// go inside.
export function openingsOf(file: string, source: string): ({ ok: true } & Places) | Refusal {
  const found = languageOf(file);
  if (!found.ok) return found;

  const elements = found.language.elements(file, source);
  const start = (element: Element) => element.start;
  const draws = (element: Element, inside: boolean) => !undrawnAt(element, elements, inside);

  return {
    ok: true,
    beside: elements.filter((each) => !fixedIn(each) && draws(each, false)).map(start),
    inside: elements.filter((each) => !closed(source, each) && draws(each, true)).map(start),
  };
}
