import { tagOf } from "./tag.ts";
import type { ClassAttribute, Element, Language } from "./language.ts";

// How strongly a selector selects: its ids, its classes, its tag names.
export type Specificity = [number, number, number];

export const compare = (one: Specificity, other: Specificity): number =>
  one[0] - other[0] || one[1] - other[1] || one[2] - other[2];

// One element as a selector sees it. `within` is the element around it in the
// file, and undefined at the top of a component, where the page may have more.
export type Node = { tag?: string; id?: string; classes: string[]; within?: Node };

const NAME = String.raw`-?[A-Za-z_\u0080-\uffff][\w\u0080-\uffff-]*`;
const COMPOUND = new RegExp(`^(?:\\*|[a-z][a-z0-9-]*)?(?:[.#]${NAME})*$`, "i");
const SIMPLE = new RegExp(`[.#]?${NAME}`, "g");

const literalOf = (element: Element, name: string) =>
  element.attributes.find((attribute) => attribute.name === name)?.value?.literal;

// The element that starts at `start`, with those around it.
export function nodeAt(
  source: string,
  elements: Element[],
  start: number,
  language: Language,
  attribute: ClassAttribute,
): Node | undefined {
  const around = elements
    .filter((element) => element.start <= start && start < element.end)
    .sort((one, other) => one.start - other.start);

  return around.reduce<Node | undefined>((within, element) => {
    const tag = tagOf(source, element, () => new Map(), language.classAttribute);
    const classes = tag.classes(attribute);

    return {
      tag: element.host ? element.name.toLowerCase() : undefined,
      id: literalOf(element, "id"),
      classes: classes.ok ? classes.value.split(/\s+/).filter(Boolean) : [],
      within,
    };
  }, undefined);
}

const simplesOf = (compound: string) => compound.match(SIMPLE) ?? [];

function isSelected(node: Node, compound: string): boolean {
  return simplesOf(compound).every((simple) => {
    const name = simple.slice(1);
    if (simple.startsWith(".")) return node.classes.includes(name);
    if (simple.startsWith("#")) return node.id === name;

    return node.tag === simple.toLowerCase();
  });
}

// Whether the elements around the node meet the rest of the selector, read from
// its end. `parts` alternates combinators and compounds, `[">", "main", ...]`.
function isWithin(node: Node, [combinator, compound, ...rest]: string[]): boolean {
  if (combinator === undefined || compound === undefined) return true;

  for (let around = node.within; around; around = around.within) {
    if (isSelected(around, compound) && isWithin(around, rest)) return true;
    if (combinator === ">") return false;
  }

  return false;
}

function specificityOf(compounds: string[]): Specificity {
  const simples = compounds.flatMap(simplesOf);
  const starting = (mark: string) => simples.filter((one) => one.startsWith(mark)).length;
  const [ids, classes] = [starting("#"), starting(".")];

  return [ids, classes, simples.length - ids - classes];
}

// How strongly a selector list selects the node by what the file states, or
// undefined when that does not say it does: a state, an attribute, a sibling,
// or an element that another file puts around it.
export function selects(node: Node, selector: string): Specificity | undefined {
  const strengths = selector.split(",").flatMap((one) => {
    const parts = one
      .trim()
      .replace(/\s*([>+~])\s*/g, "$1")
      .replace(/\s+/g, " ")
      .split(/([>+~ ])/);
    const compounds = parts.filter((_, at) => at % 2 === 0);
    const isRead =
      !parts.includes("+") &&
      !parts.includes("~") &&
      compounds.every((compound) => compound !== "" && COMPOUND.test(compound));
    if (!isRead) return [];

    const [subject, ...around] = parts.toReversed();

    return isSelected(node, subject!) && isWithin(node, around) ? [specificityOf(compounds)] : [];
  });

  return strengths.sort(compare).at(-1);
}
