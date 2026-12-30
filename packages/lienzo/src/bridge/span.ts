export type Span = { left: number; right: number; top: number; bottom: number };
export type Direction = "x" | "y";

export const EDGES = { x: ["left", "right"], y: ["top", "bottom"] } as const;

export const across = (along: Direction): Direction => (along === "x" ? "y" : "x");

export function isOutOfFlow(node: Element): boolean {
  const { position } = getComputedStyle(node);

  return position === "absolute" || position === "fixed";
}

// The axis the node's parent lays it out along, and whether it runs backwards.
export function flowOf(node: Element, others: Element[]): { along: Direction; reversed: boolean } {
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

export function union(spans: Span[]): Span {
  return {
    left: Math.min(...spans.map((one) => one.left)),
    right: Math.max(...spans.map((one) => one.right)),
    top: Math.min(...spans.map((one) => one.top)),
    bottom: Math.max(...spans.map((one) => one.bottom)),
  };
}
