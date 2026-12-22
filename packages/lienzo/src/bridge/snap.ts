import { tryValues } from "./preview.ts";
import type { Guide } from "./protocol.ts";
import { across, EDGES, isOutOfFlow, union, type Direction, type Span } from "./span.ts";

type Line = "start" | "centre" | "end";

// Two things that can line up: a line of the node with a line of another box,
// or the space before the node with the space after it.
type Shared = { along: Direction; line: Line; other: number; otherLine: Line };
type Between = { along: Direction; before: number; after: number };
type Relation = Shared | Between;

type Layout = { own: Span; others: Span[] };

const MOST_SIBLINGS = 100;
const TRIED = 8;
const STILL = 0.05;
const ALIGNED = 0.5;

const SAME_LINES: [Line, Line][] = [
  ["start", "start"],
  ["centre", "centre"],
  ["end", "end"],
];
const LINES: [Line, Line][] = [...SAME_LINES, ["start", "end"], ["end", "start"]];

let held: { node: Element; siblings: Element[]; relations: Relation[] } | undefined;

function placeOf(span: Span, along: Direction, line: Line): number {
  const [start, end] = EDGES[along];
  if (line === "centre") return (span[start] + span[end]) / 2;

  return span[line === "start" ? start : end];
}

function contentOf(node: Element): Span {
  const { left, right, top, bottom } = node.getBoundingClientRect();
  const style = getComputedStyle(node);
  const inset = (side: "left" | "right" | "top" | "bottom") =>
    Number.parseFloat(style.getPropertyValue(`padding-${side}`)) +
    Number.parseFloat(style.getPropertyValue(`border-${side}-width`));

  return {
    left: left + inset("left"),
    right: right - inset("right"),
    top: top + inset("top"),
    bottom: bottom - inset("bottom"),
  };
}

// The parent's content box is the last of the others.
function layoutOf(node: Element, siblings: Element[]): Layout {
  const others: Span[] = siblings.map((one) => one.getBoundingClientRect());
  if (node.parentElement) others.push(contentOf(node.parentElement));

  return { own: node.getBoundingClientRect(), others };
}

// What is out of the flow lines up only with a node that is out of it too.
function siblingsOf(node: Element): Element[] {
  const free = isOutOfFlow(node);

  return [...(node.parentElement?.children ?? [])]
    .slice(0, MOST_SIBLINGS)
    .filter(
      (one) => one !== node && (free || !isOutOfFlow(one)) && one.getClientRects().length > 0,
    );
}

function neighboursOf({ own, others }: Layout, along: Direction): Relation[] {
  const [start, end] = EDGES[along];
  const [near, far] = EDGES[across(along)];
  const beside = others
    .slice(0, -1)
    .map((span, index) => ({ span, index }))
    .filter(({ span }) => span[near] < own[far] && span[far] > own[near]);

  const before = beside
    .filter(({ span }) => span[end] <= own[start] + ALIGNED)
    .toSorted((a, b) => b.span[end] - a.span[end])[0];
  const after = beside
    .filter(({ span }) => span[start] >= own[end] - ALIGNED)
    .toSorted((a, b) => a.span[start] - b.span[start])[0];

  return before && after ? [{ along, before: before.index, after: after.index }] : [];
}

function relationsOf(layout: Layout): Relation[] {
  const parent = layout.others.length - 1;

  return (["x", "y"] as const).flatMap((along) => [
    ...layout.others.flatMap((_, other) =>
      (other === parent ? SAME_LINES : LINES).map(([line, otherLine]) => ({
        along,
        line,
        other,
        otherLine,
      })),
    ),
    ...neighboursOf(layout, along),
  ]);
}

// How far the two are from lining up, in px.
function offOf({ own, others }: Layout, relation: Relation): number {
  const { along } = relation;
  if ("other" in relation) {
    const other = others[relation.other]!;
    return placeOf(own, along, relation.line) - placeOf(other, along, relation.otherLine);
  }

  const [start, end] = EDGES[along];
  const before = own[start] - others[relation.before]![end];
  return before - (others[relation.after]![start] - own[end]);
}

type Snap = { relation: Relation; at: number };

// What a value moves depends on the layout: a centred box grows on both sides, a
// margin pushes what follows. So another value is tried, and each distance is
// taken to change at the rate it did.
function snapsAlong(
  node: Element,
  siblings: Element[],
  { selector, property, value }: { selector: string; property: string; value: number },
): Snap[] {
  const [now, tried] = tryValues(
    selector,
    property,
    [value, value + TRIED].map((one) => `${one}px`),
    () => layoutOf(node, siblings),
  ) as [Layout, Layout];

  return relationsOf(now).flatMap((relation) => {
    const off = offOf(now, relation);
    const rate = (offOf(tried, relation) - off) / TRIED;
    return Math.abs(rate) < STILL ? [] : [{ relation, at: Math.round(value - off / rate) }];
  });
}

// For each property, the values that line the node up with its siblings or its
// parent.
export function snapsOf(
  node: Element,
  selector: string,
  values: Record<string, number>,
): Record<string, number[]> {
  held = undefined;
  if (!node.parentElement) return {};

  const siblings = siblingsOf(node);
  const found = Object.entries(values).map(([property, value]) => ({
    property,
    snaps: snapsAlong(node, siblings, { selector, property, value }),
  }));
  held = {
    node,
    siblings,
    relations: found.flatMap(({ snaps }) => snaps.map(({ relation }) => relation)),
  };

  return Object.fromEntries(
    found.map(({ property, snaps }) => [property, [...new Set(snaps.map(({ at }) => at))]]),
  );
}

function rectOf({ left, right, top, bottom }: Span): Guide {
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function spacesOf({ own, others }: Layout, relation: Between): Guide[] {
  const { along } = relation;
  const [start, end] = EDGES[along];
  const [near, far] = EDGES[across(along)];
  const middle = placeOf(own, across(along), "centre");
  const before = others[relation.before]![end];
  const after = others[relation.after]![start];
  if (own[start] - before < 1) return [];

  return [
    { ...own, [start]: before, [end]: own[start], [near]: middle, [far]: middle },
    { ...own, [start]: own[end], [end]: after, [near]: middle, [far]: middle },
  ].map(rectOf);
}

// What lines up now, of what the drag moves: a line through the boxes that
// share it, or a line across each of two equal spaces.
export function guidesOf(): Guide[] {
  if (!held?.node.isConnected) return [];

  const { relations } = held;
  const layout = layoutOf(held.node, held.siblings);
  const { own, others } = layout;
  const lines = new Map<string, Span>();
  const spaces: Guide[] = [];

  for (const relation of relations) {
    if (Math.abs(offOf(layout, relation)) > ALIGNED) continue;
    if ("before" in relation) {
      spaces.push(...spacesOf(layout, relation));
      continue;
    }

    const { along, line } = relation;
    const [start, end] = EDGES[along];
    const at = placeOf(own, along, line);
    const key = `${along} ${at}`;
    const shared = union([
      own,
      others[relation.other]!,
      ...(lines.has(key) ? [lines.get(key)!] : []),
    ]);
    lines.set(key, { ...shared, [start]: at, [end]: at });
  }

  return [...[...lines.values()].map(rectOf), ...spaces];
}
