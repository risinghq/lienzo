export type Span = { left: number; right: number; top: number; bottom: number };
export type Direction = "x" | "y";

export const EDGES = { x: ["left", "right"], y: ["top", "bottom"] } as const;

export const across = (along: Direction): Direction => (along === "x" ? "y" : "x");

export function isOutOfFlow(node: Element): boolean {
  const { position } = getComputedStyle(node);

  return position === "absolute" || position === "fixed";
}

export function union(spans: Span[]): Span {
  return {
    left: Math.min(...spans.map((one) => one.left)),
    right: Math.max(...spans.map((one) => one.right)),
    top: Math.min(...spans.map((one) => one.top)),
    bottom: Math.max(...spans.map((one) => one.bottom)),
  };
}
