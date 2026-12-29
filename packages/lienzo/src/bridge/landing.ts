import { ATTRIBUTE, type PlacesData } from "../protocol.ts";
import { elementAt } from "./hit.ts";
import type { Landing, Rect } from "./protocol.ts";
import { EDGES, isOutOfFlow, type Direction, type Span } from "./span.ts";

type Point = { x: number; y: number };

const atOf = (node: Element) => node.getAttribute(ATTRIBUTE) ?? "";

const isShown = (node: Element) => node.getClientRects().length > 0;

// How near an element's edge a point means "beside it" and not "in it", in px
// and as a part of its size.
const EDGE = 8;
const EDGE_PART = 0.25;

// The axis the node's parent lays it out along, and whether it runs backwards.
function flowOf(node: Element, others: Element[]): { along: Direction; reversed: boolean } {
  const parent = getComputedStyle(node.parentElement ?? node);
  const isFlex = parent.display.endsWith("flex");
  const reversed = isFlex && parent.flexDirection.endsWith("reverse");
  const leftward = parent.direction === "rtl";
  const isRow =
    (isFlex && parent.flexDirection.startsWith("row")) ||
    getComputedStyle(node).display.startsWith("inline");
  if (isRow) return { along: "x", reversed: reversed !== leftward };

  // The cells of a grid, and floats, share a line without saying so.
  const own = node.getBoundingClientRect();
  const beside = others.some((other) => {
    const box = other.getBoundingClientRect();
    return other !== node && box.top < own.bottom - 1 && box.bottom > own.top + 1;
  });

  return beside ? { along: "x", reversed: leftward } : { along: "y", reversed };
}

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

// The element being dragged, unless it is a new one, and the places the server
// lists for it.
let carried: { at?: string; beside: Set<string>; inside: Set<string> } | undefined;

export function carry(at: string | undefined, places: PlacesData) {
  carried = { at, beside: new Set(places.beside), inside: new Set(places.inside) };
}

// Where the carried element would go when it is let go at the point: beside the
// nearest place in the innermost element under the point that has one, or
// inside it when it is empty. Over the element itself it stays where it is.
export function landingAt(point: Point): Landing | null {
  if (!carried) return null;
  const { at, beside: besides, inside: insides } = carried;

  const isPlace = (node: Element) => besides.has(atOf(node)) && !isOutOfFlow(node);
  const placesIn = (node: Element | null) =>
    [...(node?.children ?? [])].filter((child) => isPlace(child) && isShown(child));

  const under = elementAt(point);
  if (at !== undefined && under?.closest(`[${ATTRIBUTE}="${CSS.escape(at)}"]`)) return null;

  for (let over = under; over; over = over.parentElement) {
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
