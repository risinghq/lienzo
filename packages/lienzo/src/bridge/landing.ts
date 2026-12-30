import { ATTRIBUTE, type PlacesData } from "../protocol.ts";
import { elementAt } from "./hit.ts";
import type { Landing, Rect } from "./protocol.ts";
import { EDGES, flowOf, isOutOfFlow, type Span } from "./span.ts";

type Point = { x: number; y: number };

const atOf = (node: Element) => node.getAttribute(ATTRIBUTE) ?? "";

const isShown = (node: Element) => node.getClientRects().length > 0;

// How near an element's edge a point means "beside it" and not "in it", in px
// and as a part of its size.
const EDGE = 8;
const EDGE_PART = 0.25;

const rectOf = ({ left, top, right, bottom }: Span): Rect => ({
  x: left,
  y: top,
  width: right - left,
  height: bottom - top,
});

function beside(node: Element, siblings: Element[], point: Point): Landing {
  const { along, reversed } = flowOf(node, siblings);
  const [start, end] = EDGES[along];
  const { left, top, right, bottom } = node.getBoundingClientRect();
  const box = { left, top, right, bottom };
  const isFirst = point[along] < (box[start] + box[end]) / 2;
  const edge = box[isFirst ? start : end];

  return {
    to: atOf(node),
    place: isFirst === reversed ? "after" : "before",
    mark: rectOf({ ...box, [start]: edge, [end]: edge }),
  };
}

function distance(node: Element, { x, y }: Point): number {
  const { left, right, top, bottom } = node.getBoundingClientRect();

  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
}

function isNearEdge(node: Element, siblings: Element[], point: Point): boolean {
  const { along } = flowOf(node, siblings);
  const [start, end] = EDGES[along];
  const box = node.getBoundingClientRect();
  const reach = Math.min(EDGE, (box[end] - box[start]) * EDGE_PART);

  return point[along] - box[start] < reach || box[end] - point[along] < reach;
}

// The elements being dragged, none for a new one, and the places the server
// lists for them.
let carried: { elements: string[]; beside: Set<string>; inside: Set<string> } | undefined;

export function carry(elements: string[], places: PlacesData) {
  carried = { elements, beside: new Set(places.beside), inside: new Set(places.inside) };
}

// Where the carried elements would go when they are let go at the point: beside
// the nearest place in the innermost element under the point that has one, or
// inside it when it is empty. Over themselves they stay where they are, and a
// copy of them goes beside.
export function landingAt(point: Point, copies: boolean): Landing | null {
  if (!carried) return null;
  const { elements, beside: besides, inside: insides } = carried;

  const isCarried = (node: Element) => elements.includes(atOf(node));
  const isPlace = (node: Element) =>
    (besides.has(atOf(node)) || (copies && isCarried(node))) && !isOutOfFlow(node);
  const placesIn = (node: Element | null) =>
    [...(node?.children ?? [])].filter((child) => isPlace(child) && isShown(child));

  const under = elementAt(point);

  for (let over = under; over; over = over.parentElement) {
    if (!copies && isCarried(over)) return null;

    const siblings = placesIn(over.parentElement);
    if (isPlace(over) && isNearEdge(over, siblings, point)) return beside(over, siblings, point);

    const children = placesIn(over);
    const nearest = children.toSorted((a, b) => distance(a, point) - distance(b, point))[0];
    if (nearest) return beside(nearest, children, point);

    const isEmpty = over.children.length === 0 && !over.textContent?.trim();
    if (isEmpty && insides.has(atOf(over))) {
      return { to: atOf(over), place: "inside", mark: rectOf(over.getBoundingClientRect()) };
    }

    if (isPlace(over)) return beside(over, siblings, point);
  }

  return null;
}
