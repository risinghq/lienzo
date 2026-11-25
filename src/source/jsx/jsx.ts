import type { ClassAttribute, Language, Tag } from "../language.ts";
import { refuse } from "../refusal.ts";
import { defaultImports, elements, type Element } from "./elements.ts";
import { stamp } from "./stamp.ts";

function classes(element: Element, attribute: ClassAttribute) {
  const held = element.attributes.find((candidate) => candidate.name === attribute);

  if (!held) {
    // A spread may carry the class, and which one wins depends on its order.
    if (element.spread) return refuse(`<${element.name}> spreads props that may set ${attribute}`);

    return { ok: true as const, value: "" as const, insert: element.nameEnd };
  }

  const value = held.value;
  if (value?.literal === undefined) {
    return refuse(`${attribute} of <${element.name}> is computed, not a literal`);
  }

  return { ok: true as const, value: value.literal, start: value.start, end: value.end };
}

function member(file: string, source: string, element: Element, attribute: ClassAttribute) {
  const held = element.attributes.find((candidate) => candidate.name === attribute);
  if (!held?.value) return refuse(`<${element.name}> has no ${attribute}`);

  const found = held.value.member;
  if (!found) {
    return refuse(
      `${attribute} of <${element.name}> is not one CSS module class like {styles.card}`,
    );
  }

  const from = defaultImports(file, source).get(found.object);

  return { ok: true as const, ...found, from };
}

function tagAt(file: string, source: string, offset: number): Tag | undefined {
  const element = elements(file, source).find((candidate) => candidate.start === offset);
  if (!element) return undefined;

  const text = element.text;

  return {
    ok: true,
    name: element.name,
    text: text
      ? { ok: true, value: source.slice(text.start, text.end), ...text }
      : refuse(`<${element.name}> holds elements or expressions, not only text`),
    classes: (attribute) => classes(element, attribute),
    member: (attribute) => member(file, source, element, attribute),
  };
}

// JSX in `.jsx` and `.tsx` files, as React and Solid write it.
export const jsx: Language = { extensions: [".jsx", ".tsx"], stamp, tagAt };
