import type { Gap, Insets } from "../../../src/bridge/protocol.ts";

export const SIDES = ["top", "right", "bottom", "left"] as const;
export type Side = (typeof SIDES)[number];

export type Sides = Record<Side, number>;
export type Rect = { x: number; y: number; width: number; height: number };

export function scaled({ x, y, width, height }: Rect, scale: number): Rect {
  return { x: x * scale, y: y * scale, width: width * scale, height: height * scale };
}

export function place({ x, y, width, height }: Rect) {
  return { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` };
}

// One value of an element that a handle sets, named by where it is.
export type Spot =
  | { kind: "margin" | "padding"; side: Side }
  | { kind: "gap"; side: "row" | "column" }
  | { kind: "size"; side: "width" | "height" };
export type Band = Rect & Spot & { value: number };

export function propertyOf({ kind, side }: Spot): string {
  if (kind === "size") return side;

  return kind === "gap" ? `${side}-gap` : `${kind}-${side}`;
}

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

function bandsOf(kind: "margin" | "padding", box: Rect, sides: Sides): Band[] {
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

// The gap itself, in the middle of the space it is in: spread items leave more.
export function gapBands(gaps: Gap[], sizes: Sizes["gap"]): Band[] {
  return gaps.map(({ side, x, y, width, height }) => {
    const value = sizes[side];
    const thick = Math.min(value, side === "row" ? height : width);

    return side === "row"
      ? { kind: "gap", side, value, x, y: y + (height - thick) / 2, width, height: thick }
      : { kind: "gap", side, value, x: x + (width - thick) / 2, y, width: thick, height };
  });
}

export type Sizes = {
  margin: Sides;
  border: Sides;
  padding: Sides;
  gap: Record<"row" | "column", number>;
  // Absent where the property does nothing, as on inline text.
  size: { width?: number; height?: number };
  insets: Insets;
};
export type Handle = Spot & { value: number; x: number; y: number; length: number };

const SIDE_HANDLES = (["margin", "padding"] as const).flatMap((kind) =>
  SIDES.map((side) => ({ kind, side })),
);

export const HANDLES: Spot[] = [
  ...SIDE_HANDLES,
  { kind: "gap", side: "row" },
  { kind: "gap", side: "column" },
  { kind: "size", side: "width" },
  { kind: "size", side: "height" },
];

export const isVertical = (side: Spot["side"]) =>
  side === "top" || side === "bottom" || side === "row" || side === "height";

const FROM_EDGE = 6;
const LONGEST = 16;
const SHORTEST = 6;
const SMALLEST_BOX = 36;

const lengthOn = (along: number) => Math.min(LONGEST, Math.max(along / 3, SHORTEST));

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

  return SIDE_HANDLES.flatMap(({ kind, side }) => {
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

    return [{ kind, side, value: sizes[kind][side], ...place, length: lengthOn(along) }];
  });
}

// One value sets every gap of a side, so the first gap carries the handle: it
// moves the least while the value changes. `bands` are in screen pixels.
export function gapHandles(bands: Band[]): Handle[] {
  return (["row", "column"] as const).flatMap((side) => {
    const first = bands.find((one) => one.kind === "gap" && one.side === side);
    if (!first) return [];

    const { x, y, width, height, value } = first;
    const length = lengthOn(side === "row" ? width : height);

    return [{ kind: "gap", side, value, x: x + width / 2, y: y + height / 2, length }];
  });
}

const INSIDE = 3;
const FROM_CORNER = 14;
const SIZE_LENGTH = 12;
const SMALLEST_RESIZED = 56;

// Near the bottom right corner: the middle of an edge has the margin and padding
// handles on both sides of it. Just inside, because the frame cuts what lies
// outside it, and most pages have boxes as wide as the frame.
export function sizeHandles(box: Rect, { width, height }: Sizes["size"], scale: number): Handle[] {
  if (Math.min(box.width, box.height) * scale < SMALLEST_RESIZED) return [];

  const right = (box.x + box.width) * scale;
  const bottom = (box.y + box.height) * scale;
  const shared = { kind: "size", length: SIZE_LENGTH } as const;

  const handles: Handle[] = [];
  if (width !== undefined) {
    const place = { x: right - INSIDE, y: bottom - FROM_CORNER };
    handles.push({ ...shared, side: "width", value: width, ...place });
  }
  if (height !== undefined) {
    const place = { x: right - FROM_CORNER, y: bottom - INSIDE };
    handles.push({ ...shared, side: "height", value: height, ...place });
  }

  return handles;
}

// Padding grows into the box from its edge. Margin grows the way it pushes:
// down for top and bottom, right for left and right. A gap does the same.
function wantedValue({ kind, side, value }: Spot & { value: number }, by: number): number {
  const against = kind === "padding" && (side === "bottom" || side === "right");

  return value + (against ? -by : by);
}

export type Pull = { step: number; snaps: number[]; reach: number };

function pulled(wanted: number, { step, snaps, reach }: Pull): number {
  const far = (value: number) => Math.abs(value - wanted);
  const [nearest] = snaps.toSorted((a, b) => far(a) - far(b));
  if (nearest !== undefined && far(nearest) <= reach) return nearest;

  return Math.round(wanted / step) * step;
}

export function draggedValue(spot: Spot & { value: number }, by: number, pull: Pull): number {
  const lowest = Math.min(0, spot.value);
  const snaps = pull.snaps.filter((one) => one >= lowest);

  return Math.max(lowest, pulled(wantedValue(spot, by), { ...pull, snaps }));
}

// Where a side is now also pulls, so a drag along one axis leaves the other.
export function draggedInset(side: Side, value: number, by: number, pull: Pull): number {
  const wanted = value + (side === "right" || side === "bottom" ? -by : by);

  return pulled(wanted, { ...pull, snaps: [value, ...pull.snaps] });
}
