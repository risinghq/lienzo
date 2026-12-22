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

export type Sizes = { margin: Sides; border: Sides; padding: Sides };
export type Handle = {
  kind: Band["kind"];
  side: Side;
  value: number;
  x: number;
  y: number;
  length: number;
};

export const HANDLES = (["margin", "padding"] as const).flatMap((kind) =>
  SIDES.map((side) => ({ kind, side })),
);

export const isVertical = (side: Side) => side === "top" || side === "bottom";

const FROM_EDGE = 6;
const LONGEST = 16;
const SHORTEST = 6;
const SMALLEST_BOX = 36;

// In screen pixels: a handle keeps its size and its distance from the edge at
// any zoom, so a side of 0 can still be taken.
export function spacingHandles(box: Rect, sizes: Sizes, scale: number): Handle[] {
  const { margin, border, padding } = sizes;
  const outer = {
    x: box.x * scale,
    y: box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
  const inner = {
    x: outer.x + border.left * scale,
    y: outer.y + border.top * scale,
    width: outer.width - (border.left + border.right) * scale,
    height: outer.height - (border.top + border.bottom) * scale,
  };

  return HANDLES.flatMap(({ kind, side }) => {
    const rect = kind === "margin" ? outer : inner;
    const across = isVertical(side) ? rect.height : rect.width;
    const along = isVertical(side) ? rect.width : rect.height;
    if (across < SMALLEST_BOX) return [];

    const inward =
      kind === "margin"
        ? -Math.max((margin[side] * scale) / 2, FROM_EDGE)
        : Math.max((padding[side] * scale) / 2, Math.min(FROM_EDGE, across / 4));
    const middle = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const place = {
      top: { ...middle, y: rect.y + inward },
      right: { ...middle, x: rect.x + rect.width - inward },
      bottom: { ...middle, y: rect.y + rect.height - inward },
      left: { ...middle, x: rect.x + inward },
    }[side];
    const length = Math.min(LONGEST, Math.max(along / 3, SHORTEST));

    return [{ kind, side, value: sizes[kind][side], ...place, length }];
  });
}

// Padding grows into the box from its edge. Margin grows the way it pushes:
// down for top and bottom, right for left and right.
export function draggedValue(
  { kind, side, value }: Pick<Handle, "kind" | "side" | "value">,
  by: number,
  step: number,
): number {
  const against = kind === "padding" && (side === "bottom" || side === "right");
  const wanted = value + (against ? -by : by);

  return Math.max(Math.min(0, value), Math.round(wanted / step) * step);
}
