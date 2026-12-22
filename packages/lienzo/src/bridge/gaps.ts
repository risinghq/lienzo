import type { Gap } from "./protocol.ts";

type Span = { left: number; right: number; top: number; bottom: number };
type Direction = "x" | "y";

const EDGES = { x: ["left", "right"], y: ["top", "bottom"] } as const;

// The gaps are measured every animation frame, and one value sets them all, so
// the start of a long list is enough.
const MOST_ITEMS = 100;

function isOutOfFlow(node: Element): boolean {
  const { position } = getComputedStyle(node);

  return position === "absolute" || position === "fixed";
}

// A run of text between two elements is an item of its own in a flex or grid
// container, however many text nodes it is made of.
function itemsOf(node: Element): Span[] {
  const items: Span[] = [];
  let text: Range | undefined;
  const endText = () => {
    if (text?.toString().trim()) items.push(text.getBoundingClientRect());
    text = undefined;
  };

  for (const child of node.childNodes) {
    if (items.length === MOST_ITEMS) break;
    if (child instanceof Text) {
      if (!text) {
        text = document.createRange();
        text.setStartBefore(child);
      }
      text.setEndAfter(child);
    } else if (child instanceof Element) {
      endText();
      if (!isOutOfFlow(child)) items.push(child.getBoundingClientRect());
    }
  }
  endText();

  return items.filter((one) => one.right > one.left || one.bottom > one.top);
}

function union(spans: Span[]): Span {
  return {
    left: Math.min(...spans.map((one) => one.left)),
    right: Math.max(...spans.map((one) => one.right)),
    top: Math.min(...spans.map((one) => one.top)),
    bottom: Math.max(...spans.map((one) => one.bottom)),
  };
}

// Items that overlap in one direction share a line across it.
function linesOf(items: Span[], across: Direction): Span[][] {
  const [start, end] = EDGES[across];
  const lines: Span[][] = [];
  let reached = -Infinity;

  for (const item of items.toSorted((a, b) => a[start] - b[start])) {
    if (item[start] < reached - 0.5) lines.at(-1)!.push(item);
    else lines.push([item]);
    reached = Math.max(reached, item[end]);
  }

  return lines;
}

function between(spans: Span[], along: Direction): Gap[] {
  const [start, end] = EDGES[along];
  const sorted = spans.toSorted((a, b) => a[start] - b[start]);
  const { left, right, top, bottom } = union(spans);

  return sorted.slice(1).flatMap((next, at): Gap[] => {
    const from = sorted[at]![end];
    const size = next[start] - from;
    // Rounding can put two touching items a hair over each other.
    if (size < -0.5) return [];

    const thick = Math.max(size, 0);
    return along === "x"
      ? [{ side: "column", x: from, y: top, width: thick, height: bottom - top }]
      : [{ side: "row", x: left, y: from, width: right - left, height: thick }];
  });
}

// The free space between the items of a flex or grid container. It holds the
// container's gap, and more when the items are spread or have margins.
export function gapsOf(node: Element): Gap[] {
  const { display, flexDirection, flexWrap, writingMode } = getComputedStyle(node);
  const flex = display.endsWith("flex");
  if ((!flex && !display.endsWith("grid")) || writingMode !== "horizontal-tb") return [];

  const items = itemsOf(node);
  if (items.length < 2) return [];

  const main = flex && flexDirection.startsWith("column") ? "y" : "x";
  const cross = main === "x" ? "y" : "x";
  const lines = flex && flexWrap === "nowrap" ? [items] : linesOf(items, cross);

  return [...lines.flatMap((line) => between(line, main)), ...between(lines.map(union), cross)];
}
