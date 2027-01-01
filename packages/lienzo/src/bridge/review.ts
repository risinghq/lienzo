import { computedOf } from "./computed.ts";
import type { Finding, Ref } from "./protocol.ts";
import { EDGES, isOutOfFlow, type Direction } from "./span.ts";

// What a designer sees by eye and a browser can measure: things that are almost
// alike. Two sizes far apart are a choice, and two a hair apart are a slip, so
// every rule looks for a near miss and says nothing of a clear difference.

type Found = Omit<Finding, "ref" | "count"> & { node: Element };

const CONTROL =
  "a[href], button, input:not([type=hidden], [type=checkbox], [type=radio], [type=range]), select, textarea, [role=button], [role=group], [role=radiogroup], [role=tablist], fieldset";

const MOST_NODES = 4_000;
const MOST_FINDINGS = 60;

// Below it the difference is the browser's rounding.
const ROUNDING = 0.6;

const rounded = (value: number) => Math.round(value * 10) / 10;
const px = (value: number) => `${rounded(value)}px`;
const numberOf = (node: Element, property: string) =>
  Number.parseFloat(computedOf(node, property)) || 0;

const isNear = (difference: number, most: number) => difference > ROUNDING && difference <= most;

// A link that waits above the page until it has the focus is not on it yet.
function isShown(node: Element): boolean {
  const { width, height, right, bottom } = node.getBoundingClientRect();
  const isOnPage = right + scrollX > 0 && bottom + scrollY > 0;

  return width > 1 && height > 1 && isOnPage && node.checkVisibility({ visibilityProperty: true });
}

const CLEAR = /^(transparent|rgba\(.*, 0\)|.*\/ 0\))$/;

// Whether the node draws an edge a person can see.
function isBoxed(node: Element): boolean {
  const { backgroundColor, backgroundImage, borderTopWidth, borderBottomWidth, boxShadow } =
    getComputedStyle(node);
  const hasBorder =
    Number.parseFloat(borderTopWidth) > 0 && Number.parseFloat(borderBottomWidth) > 0;

  return (
    hasBorder || !CLEAR.test(backgroundColor) || backgroundImage !== "none" || boxShadow !== "none"
  );
}

const itemsOf = (node: Element) =>
  [...node.children].filter((child) => !isOutOfFlow(child) && isShown(child));

// The value most of them have, and those a little off it.
function majority<T>(items: T[], valueOf: (item: T) => number): number | undefined {
  const groups = Map.groupBy(items, (item) => rounded(valueOf(item)));
  const [first, second] = [...groups].toSorted(([, a], [, b]) => b.length - a.length);
  if (!first || first[1].length < 2 || first[1].length === second?.[1].length) return undefined;

  return first[0];
}

// The visible box of a control: a form or a label around a field draws it for
// the field.
function controlIn(item: Element): Element | undefined {
  let node = item;
  for (let depth = 0; depth < 4; depth += 1) {
    if (isBoxed(node)) {
      return node.matches(CONTROL) || node.querySelector(CONTROL) ? node : undefined;
    }

    const inner = itemsOf(node);
    if (inner.length !== 1) return undefined;
    node = inner[0]!;
  }

  return undefined;
}

// A taller box is a card that holds controls, not a control.
const TALLEST_CONTROL = 80;
const UNEVEN_HEIGHT = 12;

function unevenHeights(items: Element[]): Found[] {
  const controls = items
    .flatMap((item) => controlIn(item) ?? [])
    .map((node) => ({
      node,
      box: node.getBoundingClientRect(),
    }));

  return controls.slice(1).flatMap(({ node, box }, at) => {
    const before = controls[at]!.box;
    const isBeside =
      box.left >= before.right - 1 && box.top < before.bottom && box.bottom > before.top;
    if (!isBeside || Math.max(box.height, before.height) > TALLEST_CONTROL) return [];
    if (!isNear(Math.abs(box.height - before.height), UNEVEN_HEIGHT)) return [];

    return {
      node,
      rule: "height",
      text: `${px(box.height)} tall, beside a control of ${px(before.height)}`,
      // Elsewhere the padding would add to it.
      fix:
        computedOf(node, "box-sizing") === "border-box"
          ? { property: "height", value: px(before.height) }
          : undefined,
    };
  });
}

const OFF_LINE = 4;

// Items stacked in a column that miss the edge the others share. A negative
// margin pulls one there on purpose: the first digit of a large number has space
// of its own.
function offLine(items: Element[]): Found[] {
  if (items.length < 3) return [];

  const boxes = items.map((node) => ({ node, box: node.getBoundingClientRect() }));
  const isColumn = boxes.slice(1).every(({ box }, at) => box.top >= boxes[at]!.box.bottom - 1);
  if (!isColumn) return [];

  const edge = majority(boxes, ({ box }) => box.left);
  if (edge === undefined) return [];

  return boxes.flatMap(({ node, box }) => {
    const off = box.left - edge;
    if (!isNear(Math.abs(off), OFF_LINE) || numberOf(node, "margin-left") < 0) return [];

    return {
      node,
      rule: "line",
      text: `Starts ${px(Math.abs(off))} ${off > 0 ? "after" : "before"} the edge the others share`,
    };
  });
}

const UNEVEN_GAP = 6;

function gapsAlong(items: Element[], along: Direction) {
  const [start, end] = EDGES[along];
  const boxes = items.map((node) => ({ node, box: node.getBoundingClientRect() }));

  return boxes.slice(1).map(({ node, box }, at) => ({
    node,
    size: box[start] - boxes[at]!.box[end],
  }));
}

// Items of one kind in a line or a column, with one space a little off the
// others. The space of a heading over its text is a rhythm of its own.
function unevenGaps(items: Element[]): Found[] {
  const isOneKind = items.every((item) => item.localName === items[0]!.localName);
  if (items.length < 4 || !isOneKind) return [];

  for (const along of ["y", "x"] as const) {
    const gaps = gapsAlong(items, along);
    if (gaps.some(({ size }) => size < -ROUNDING)) continue;

    const usual = majority(gaps, ({ size }) => size);
    if (usual === undefined) return [];

    return gaps
      .filter(({ size }) => isNear(Math.abs(size - usual), UNEVEN_GAP))
      .map(({ node, size }) => ({
        node,
        rule: "gap",
        text: `${px(size)} from the one before it, where the others leave ${px(usual)}`,
      }));
  }

  return [];
}

const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"];
const LARGEST_RADIUS = 48;

// One radius for the four corners, or none. A pill has no radius to compare.
function radiusOf(node: Element): number | undefined {
  const [first, ...others] = CORNERS.map((corner) => computedOf(node, `border-${corner}-radius`));
  if (!first?.endsWith("px") || others.some((other) => other !== first)) return undefined;

  const radius = Number.parseFloat(first);
  const { height } = node.getBoundingClientRect();

  return radius > LARGEST_RADIUS || radius * 2 >= height ? undefined : radius;
}

const OFF_CORNER = 1.5;

// Corners one inside the other follow one curve when the inner radius is the
// outer one less the space between them.
function unevenCorners(node: Element, items: Element[]): Found[] {
  const outer = radiusOf(node);
  if (!outer || !isBoxed(node)) return [];

  const box = node.getBoundingClientRect();

  return items.flatMap((item) => {
    const inner = radiusOf(item);
    if (!inner || !isBoxed(item)) return [];

    const own = item.getBoundingClientRect();
    const inset = Math.min(own.left - box.left, box.right - own.right);
    const above = Math.min(own.top - box.top, box.bottom - own.bottom);
    if (Math.abs(inset - above) > 1 || inset < 1 || inset >= outer) return [];

    const wanted = outer - inset;
    if (Math.abs(inner - wanted) <= OFF_CORNER) return [];

    return {
      node: item,
      rule: "corner",
      text: `Corner of ${px(inner)} inside one of ${px(outer)}, ${px(inset)} apart: ${px(wanted)} follows its curve`,
      fix: { property: "border-radius", value: px(wanted) },
    };
  });
}

const hasWords = (node: Element) =>
  [...node.childNodes].some((child) => child instanceof Text && child.data.trim().length > 1);

// Spaced capitals on a small label. A large heading in capitals is a choice.
const LARGEST_LABEL = 16;

function spacedCapitals(node: Element): Found[] {
  const isLabel =
    computedOf(node, "text-transform") === "uppercase" &&
    numberOf(node, "letter-spacing") > 0 &&
    numberOf(node, "font-size") <= LARGEST_LABEL;
  if (!isLabel) return [];

  return [
    {
      node,
      rule: "capitals",
      text: "A small label in spaced capitals: plain words read faster",
      fix: { property: "text-transform", value: "none" },
    },
  ];
}

// The radius of a corner that stands by itself. One inside another follows it.
function ownRadius(node: Element): number | undefined {
  for (let around = node.parentElement; around; around = around.parentElement) {
    if (around.matches("body")) break;
    if (isBoxed(around) && radiusOf(around)) return undefined;
  }

  return radiusOf(node);
}

// The lengths the project names on its root, in px. What has a name was chosen.
function namedLengths(): Set<number> {
  const lengths = new Set<number>();
  const root = document.documentElement;
  const rem = numberOf(root, "font-size");

  for (const [name, values] of root.computedStyleMap?.() ?? []) {
    if (!name.startsWith("--")) continue;

    const [, size, unit] = /^\s*([\d.]+)(px|rem)\s*$/.exec(String(values)) ?? [];
    if (size) lengths.add(rounded(Number(size) * (unit === "rem" ? rem : 1)));
  }

  return lengths;
}

// A size used once or twice, a hair from one the page uses often, was typed and
// not chosen.
const RARE = 2;
const OFTEN = 4;

function strays(
  sizes: { node: Element; size: number }[],
  named: Set<number>,
  about: { rule: Finding["rule"]; property: string; what: string; most: number },
): Found[] {
  const groups = Map.groupBy(sizes, ({ size }) => rounded(size));
  const common = [...groups].filter(([, used]) => used.length >= OFTEN).map(([size]) => size);

  return [...groups].flatMap(([size, used]) => {
    if (used.length > RARE || named.has(size)) return [];

    const far = (other: number) => Math.abs(other - size);
    const [nearest] = common.toSorted((a, b) => far(a) - far(b));
    if (nearest === undefined || !isNear(far(nearest), about.most)) return [];

    return used.map(({ node }) => ({
      node,
      rule: about.rule,
      text: `${about.what} of ${px(size)}, where the page uses ${px(nearest)}`,
      fix: { property: about.property, value: px(nearest) },
    }));
  });
}

// Reads the page as it is laid out now. `refOf` names a node by the source that
// drew it, so what a list draws many times is told once.
export function reviewOf(refOf: (node: Element) => Ref | null): Finding[] {
  const nodes = [...document.body.querySelectorAll("*")]
    .filter((node) => node instanceof HTMLElement)
    .slice(0, MOST_NODES)
    .filter(isShown);

  const texts = nodes.filter(hasWords);
  const fontSizes = texts.map((node) => ({ node, size: numberOf(node, "font-size") }));
  const radii = nodes.filter(isBoxed).flatMap((node) => {
    const size = ownRadius(node);
    return size ? { node, size } : [];
  });

  const named = namedLengths();
  const found = [
    ...nodes.flatMap((node) => {
      const items = itemsOf(node);
      if (items.length === 0) return [];

      return [
        ...unevenHeights(items),
        ...offLine(items),
        ...unevenGaps(items),
        ...unevenCorners(node, items),
      ];
    }),
    ...strays(fontSizes, named, { rule: "size", property: "font-size", what: "Text", most: 1.5 }),
    ...strays(radii, named, {
      rule: "radius",
      property: "border-radius",
      what: "A corner",
      most: 2,
    }),
    ...texts.flatMap(spacedCapitals),
  ];

  const byPlace = new Map<string, Finding>();
  for (const { node, ...told } of found) {
    const ref = refOf(node);
    if (!ref) continue;

    const key = `${told.rule} ${ref.at || ref.index}`;
    const known = byPlace.get(key);
    if (known) known.count += 1;
    else byPlace.set(key, { ...told, ref, count: 1 });
  }

  return [...byPlace.values()].slice(0, MOST_FINDINGS);
}
