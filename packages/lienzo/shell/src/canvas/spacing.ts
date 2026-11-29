export const SIDES = ["top", "right", "bottom", "left"] as const;
export type Side = (typeof SIDES)[number];

export type Sides = Record<Side, number>;
export type Rect = { x: number; y: number; width: number; height: number };
export type Band = Rect & { kind: "margin" | "padding"; side: Side; value: number };

function around(box: Rect, sides: Sides): Record<Side, Rect> {
  const { x, y, width, height } = box;
  const middle = height - sides.top - sides.bottom;

  return {
    top: { x, y, width, height: sides.top },
    right: { x: x + width - sides.right, y: y + sides.top, width: sides.right, height: middle },
    bottom: { x, y: y + height - sides.bottom, width, height: sides.bottom },
    left: { x, y: y + sides.top, width: sides.left, height: middle },
  };
}

function bandsOf(kind: Band["kind"], box: Rect, sides: Sides): Band[] {
  const rects = around(box, sides);

  return SIDES.map((side) => ({ kind, side, value: sides[side], ...rects[side] })).filter(
    (one) => one.width > 0 && one.height > 0,
  );
}

export function spacingBands(box: Rect, margin: Sides, border: Sides, padding: Sides): Band[] {
  const outer = {
    x: box.x - margin.left,
    y: box.y - margin.top,
    width: box.width + margin.left + margin.right,
    height: box.height + margin.top + margin.bottom,
  };
  const inner = {
    x: box.x + border.left,
    y: box.y + border.top,
    width: box.width - border.left - border.right,
    height: box.height - border.top - border.bottom,
  };

  return [...bandsOf("margin", outer, margin), ...bandsOf("padding", inner, padding)];
}
