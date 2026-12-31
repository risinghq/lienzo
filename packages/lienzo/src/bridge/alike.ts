import { computedOf } from "./computed.ts";

// Elements a design gives one shape: their place among their siblings says that
// they do the same job, and their look says that they are drawn the same.

const MOST = 24;

// How far up the two may hang from one parent: a link in a list item is two.
const DEEPEST = 2;

const CONTROL = "a[href], button, input, select, textarea, summary, [role=button], [role=tab]";

const SHAPE = [
  "display",
  "font-size",
  "border-top-left-radius",
  "border-top-width",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
];

const shapeOf = (node: Element) => SHAPE.map((property) => computedOf(node, property)).join("|");

// Two controls of one shape do the same job. Of anything else, the source has
// to give both the same classes: two bare paragraphs also look the same.
function isSameJob(one: Element, other: Element): boolean {
  if (one.localName !== other.localName) return false;
  if (one.matches(CONTROL)) return other.matches(CONTROL);

  const classes = one.getAttribute("class")?.trim();
  return Boolean(classes) && classes === other.getAttribute("class")?.trim();
}

const siblingsOf = (node: Element) =>
  [...(node.parentElement?.children ?? [])].filter((one) => one !== node);

// The elements that stand in each sibling of a wrapper as the node stands in
// its own.
function cousinsOf(node: Element, depth: number): Element[] {
  const steps: number[] = [];
  let wrapper = node;
  for (let level = 0; level < depth; level += 1) {
    const parent = wrapper.parentElement;
    if (!parent) return [];

    steps.unshift([...parent.children].indexOf(wrapper));
    wrapper = parent;
  }

  return siblingsOf(wrapper)
    .filter((one) => one.localName === wrapper.localName)
    .flatMap(
      (one) => steps.reduce<Element | undefined>((at, step) => at?.children[step], one) ?? [],
    );
}

// The nearest ones only: a link in a menu is like the links of that menu, and
// not like those of the menu beside it.
export function alikeTo(node: Element): Element[] {
  const shape = shapeOf(node);

  for (let depth = 0; depth <= DEEPEST; depth += 1) {
    const found = cousinsOf(node, depth)
      .filter((one) => isSameJob(node, one) && one.getClientRects().length > 0)
      .filter((one) => shapeOf(one) === shape);
    if (found.length > 0) return found.slice(0, MOST);
  }

  return [];
}
