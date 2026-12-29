type Point = { x: number; y: number };

const PSEUDO = ["::before", "::after"];

const holds = ({ left, top, right, bottom }: DOMRect, { x, y }: Point) =>
  left <= x && x <= right && top <= y && y <= bottom;

const drawsPseudo = (node: Element) =>
  PSEUDO.some((pseudo) => {
    const { content } = getComputedStyle(node, pseudo);
    return content !== "none" && content !== "normal";
  });

function textRects(node: Element): DOMRect[] {
  const range = document.createRange();

  return [...node.childNodes]
    .filter((child) => child.nodeType === Node.TEXT_NODE)
    .flatMap((child) => {
      range.selectNode(child);
      return [...range.getClientRects()];
    });
}

// Whether only a pseudo-element of the node is at the point, away from the
// node's own boxes and words.
function isPseudoAt(node: Element, point: Point): boolean {
  if (!drawsPseudo(node)) return false;
  const boxes = [...node.getClientRects()];

  return boxes.length > 0 && ![...boxes, ...textRects(node)].some((box) => holds(box, point));
}

// The element a person sees at the point. A link stretched over its card with
// an `::after` takes every click there, and is not what they point at.
export function elementAt(point: Point): Element | null {
  const top = document.elementFromPoint(point.x, point.y);
  if (!top || !isPseudoAt(top, point)) return top;

  const stack = document.elementsFromPoint(point.x, point.y);
  return stack.find((node) => !isPseudoAt(node, point)) ?? top;
}
