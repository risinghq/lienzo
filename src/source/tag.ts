import type { Absent, ClassAttribute, Element, Listed, Member, Tag } from "./language.ts";
import { refuse, type Refusal } from "./refusal.ts";

function classes(element: Element, attribute: ClassAttribute): Listed | Absent | Refusal {
  const held = element.attributes.find((candidate) => candidate.name === attribute);

  if (!held) {
    // A spread may carry the class, and which one wins depends on its order.
    if (element.spread) return refuse(`<${element.name}> spreads props that may set ${attribute}`);

    return { ok: true, value: "", insert: element.nameEnd };
  }

  const value = held.value;
  if (value?.literal === undefined) {
    return refuse(`${attribute} of <${element.name}> is computed, not a literal`);
  }

  return {
    ok: true,
    value: value.literal,
    start: value.start,
    end: value.end,
    attribute: { start: held.start, end: held.end },
  };
}

function member(
  element: Element,
  attribute: ClassAttribute,
  imports: () => Map<string, string>,
): Member | Refusal {
  const held = element.attributes.find((candidate) => candidate.name === attribute);
  if (!held?.value) return refuse(`<${element.name}> has no ${attribute}`);

  const found = held.value.member;
  if (!found) {
    return refuse(
      `${attribute} of <${element.name}> is not one CSS module class like {styles.card}`,
    );
  }

  return { ok: true, ...found, from: imports().get(found.object) };
}

// What the source states about an element, and the reason for each value it
// does not state. Every language answers through these rules.
export function tagOf(source: string, element: Element, imports: () => Map<string, string>): Tag {
  const text = element.text;

  return {
    ok: true,
    name: element.name,
    text: text
      ? { ok: true, value: source.slice(text.start, text.end), ...text }
      : refuse(`<${element.name}> holds elements or expressions, not only text`),
    classes: (attribute) => classes(element, attribute),
    member: (attribute) => member(element, attribute, imports),
  };
}
