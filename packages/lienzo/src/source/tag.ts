import type { Absent, ClassAttribute, Element, Listed, Member, Tag } from "./language.ts";
import { refuse, type Refusal } from "./refusal.ts";

// Elements that never have content, in every language.
export const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

function classes(element: Element, attribute: ClassAttribute): Listed | Absent | Refusal {
  // A literal wins over a computed value of the same attribute, as a `class`
  // beside a `:class` merges in Vue rather than overriding it.
  const held = element.attributes.filter((candidate) => candidate.name === attribute);
  const stated = held.find((candidate) => candidate.value?.literal !== undefined) ?? held[0];

  if (!stated) {
    // A spread may carry the class, and which one wins depends on its order.
    if (element.spread) return refuse(`<${element.name}> spreads props that may set ${attribute}`);

    return { ok: true, value: "", insert: element.nameEnd, name: attribute };
  }

  const value = stated.value;
  const first = value?.strings?.[0];
  if (value && first && value.literal === undefined) {
    return {
      ok: true,
      ...first,
      attribute: { start: stated.start, end: stated.end },
      strings: value.strings,
    };
  }

  if (value?.literal === undefined) {
    return refuse(`${attribute} of <${element.name}> is computed, not a literal`);
  }

  return {
    ok: true,
    value: value.literal,
    start: value.start,
    end: value.end,
    attribute: { start: stated.start, end: stated.end },
  };
}

function member(
  element: Element,
  attribute: ClassAttribute,
  imports: () => Map<string, string>,
): Member | Refusal {
  const held = element.attributes.filter((candidate) => candidate.name === attribute);
  const bound = held.find((candidate) => candidate.value?.member) ?? held[0];
  if (!bound?.value) return refuse(`<${element.name}> has no ${attribute}`);

  const found = bound.value.member;
  if (!found) {
    return refuse(
      `${attribute} of <${element.name}> is not one CSS module class like {styles.card}`,
    );
  }

  return { ok: true, ...found, from: imports().get(found.object) };
}

// What the source states about an element, and the reason for each value it
// does not state. Every language answers through these rules.
// A language that fixes its class attribute overrides the project's.
export function tagOf(
  source: string,
  element: Element,
  imports: () => Map<string, string>,
  fixed?: ClassAttribute,
): Tag {
  const text = element.text;

  return {
    ok: true,
    name: element.name,
    image: element.name === "img" || element.image !== undefined,
    text: VOID.has(element.name)
      ? refuse(`<${element.name}> has no content`)
      : text
        ? { ok: true, value: source.slice(text.start, text.end), ...text }
        : refuse(`<${element.name}> holds elements or expressions, not only text`),
    classes: (attribute) => classes(element, fixed ?? attribute),
    member: (attribute) => member(element, fixed ?? attribute, imports),
  };
}
