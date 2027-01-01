import type { Rect } from "../lib/spacing.ts";

// A measured line, `value` long, along its axis.
export type Distance = Rect & { along: "x" | "y"; value: number };

// `reach` carries an edge to a line that ends beside the box, not on it.
export type Distances = { lines: Distance[]; reach: Rect[] };

type Range = { start: number; end: number };

const NOTHING = 0.5;

const rangesOf = ({ x, y, width, height }: Rect) => ({
  x: { start: x, end: x + width },
  y: { start: y, end: y + height },
});

const overlaps = (a: Range, b: Range) => a.start < b.end && b.start < a.end;

function lineAlong(along: "x" | "y", from: number, to: number, at: number): Distance {
  const start = Math.min(from, to);
  const value = Math.abs(to - from);

  return along === "x"
    ? { along, value, x: start, y: at, width: value, height: 0 }
    : { along, value, x: at, y: start, width: 0, height: value };
}

function reachTo(across: "x" | "y", range: Range, at: number, edge: number): Rect[] {
  if (at >= range.start && at <= range.end) return [];

  const { x, y, width, height } = lineAlong(
    across,
    at < range.start ? range.start : range.end,
    at,
    edge,
  );
  return [{ x, y, width, height }];
}

// Between boxes that overlap, from each edge to the other's same edge. Between
// boxes apart, the space on each axis that parts them.
export function distancesBetween(from: Rect, to: Rect): Distances {
  const a = rangesOf(from);
  const b = rangesOf(to);
  const together = overlaps(a.x, b.x) && overlaps(a.y, b.y);
  const found: Distances = { lines: [], reach: [] };

  for (const along of ["x", "y"] as const) {
    const across = along === "x" ? "y" : "x";
    const [own, other] = [a[along], b[along]];
    const [ownAcross, otherAcross] = [a[across], b[across]];
    const shared = overlaps(ownAcross, otherAcross);
    const at = shared
      ? (Math.max(ownAcross.start, otherAcross.start) + Math.min(ownAcross.end, otherAcross.end)) /
        2
      : (ownAcross.start + ownAcross.end) / 2;

    if (together) {
      for (const edge of ["start", "end"] as const) {
        const line = lineAlong(along, own[edge], other[edge], at);
        if (line.value >= NOTHING) found.lines.push(line);
      }
      continue;
    }

    if (overlaps(own, other)) continue;

    const after = other.start >= own.end;
    const edge = after ? other.start : other.end;
    found.lines.push(lineAlong(along, after ? own.end : own.start, edge, at));
    found.reach.push(...reachTo(across, otherAcross, at, edge));
  }

  return found;
}
