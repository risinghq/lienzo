import { computedOf } from "./computed.ts";
import type { Arranged } from "./protocol.ts";
import { across, EDGES, flowOf, type Direction } from "./span.ts";

// Elements that hold text and what stands in a line of it, so no `<div>`.
const PHRASING =
  /^(p|h[1-6]|span|a|button|label|em|strong|small|b|i|u|s|q|cite|code|summary|legend|dt)$/;

const isInline = (node: Element) => getComputedStyle(node).display.startsWith("inline");

// Margins stay between the items of a flex container, and are no part of its
// gap.
function spaceBetween(one: Element, next: Element, along: Direction): number {
  const [start, end] = EDGES[along];
  const distance = next.getBoundingClientRect()[start] - one.getBoundingClientRect()[end];
  const margin = (node: Element, side: string) =>
    Number.parseFloat(getComputedStyle(node).getPropertyValue(`margin-${side}`)) || 0;

  return distance - margin(one, end) - margin(next, start);
}

function gapOf(nodes: Element[], along: Direction): number {
  const [start] = EDGES[along];
  const inOrder = nodes.toSorted(
    (one, other) => one.getBoundingClientRect()[start] - other.getBoundingClientRect()[start],
  );
  const spaces = inOrder
    .slice(1)
    .map((node, index) => spaceBetween(inOrder[index]!, node, along))
    .toSorted((one, other) => one - other);

  return Math.max(0, Math.round(spaces[Math.floor(spaces.length / 2)] ?? 0));
}

// How the nodes line up across their direction. Nothing when both their sides
// do, as a container stretches its items by itself.
function alignmentOf(nodes: Element[], along: Direction): string | undefined {
  const [start, end] = EDGES[across(along)];
  const boxes = nodes.map((node) => node.getBoundingClientRect());
  const agree = (of: (box: DOMRect) => number) =>
    boxes.every((box) => Math.abs(of(box) - of(boxes[0]!)) < 1);

  const isStart = agree((box) => box[start]);
  const isEnd = agree((box) => box[end]);
  if (isStart && isEnd) return undefined;
  if (isStart) return "flex-start";
  if (isEnd) return "flex-end";

  return agree((box) => box[start] + box[end]) ? "center" : undefined;
}

// The container that would hold the nodes as they lie on the page now.
export function arrangedAs(nodes: Element[]): Arranged | null {
  const [first] = nodes;
  if (!first?.parentElement) return null;

  const { display, flexDirection } = getComputedStyle(first.parentElement);
  const isFlex = display.endsWith("flex");
  const { along } = flowOf(first, nodes);
  const direction = isFlex ? flexDirection : along === "x" ? "row" : "column";
  const align = isFlex ? computedOf(first.parentElement, "align-items") : alignmentOf(nodes, along);
  const gap = gapOf(nodes, along);
  const isPhrasing = PHRASING.test(first.parentElement.localName);

  return {
    tag: isPhrasing ? "span" : "div",
    style: {
      display: !isFlex && nodes.every(isInline) ? "inline-flex" : "flex",
      ...(direction !== "row" && { "flex-direction": direction }),
      ...(align !== undefined && align !== "normal" && { "align-items": align }),
      ...(gap > 0 && { gap: `${gap}px` }),
    },
  };
}
