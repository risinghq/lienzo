import type { Guide } from "../../../../src/bridge/protocol.ts";
import type { Guides } from "./canvas-guides.ts";
import type { FrameBox } from "./frame-layout.ts";

type Axis = "x" | "y";
type Candidate = { offset: number; guides: Guide[] };
const lengthOf = (axis: Axis) => (axis === "x" ? "width" : "height");
const across = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
const end = (box: FrameBox, axis: Axis) => box[axis] + box[lengthOf(axis)];
const overlaps = (a: FrameBox, b: FrameBox, axis: Axis) =>
  a[axis] < end(b, axis) && end(a, axis) > b[axis];

function line(axis: Axis, at: number, from: number, to: number): Guide {
  return axis === "x"
    ? { x: at, y: from, width: 0, height: to - from }
    : { x: from, y: at, width: to - from, height: 0 };
}

const edgesOf = (box: FrameBox, axis: Axis) => [
  box[axis],
  box[axis] + box[lengthOf(axis)] / 2,
  end(box, axis),
];

function toGuides(own: FrameBox, guides: Guides, axis: Axis): Candidate[] {
  const cross = across(axis);

  return edgesOf(own, axis).flatMap((at) =>
    guides[axis].map((there) => ({
      offset: there - at,
      guides: [line(axis, there, own[cross], end(own, cross))],
    })),
  );
}

function aligned(own: FrameBox, other: FrameBox, axis: Axis): Candidate[] {
  const cross = across(axis);

  return edgesOf(own, axis).flatMap((at) =>
    edgesOf(other, axis).map((there) => ({
      offset: there - at,
      guides: [
        line(
          axis,
          there,
          Math.min(own[cross], other[cross]),
          Math.max(end(own, cross), end(other, cross)),
        ),
      ],
    })),
  );
}

function gapLine(a: FrameBox, b: FrameBox, axis: Axis): Guide {
  const cross = across(axis);
  const middle = (Math.max(a[cross], b[cross]) + Math.min(end(a, cross), end(b, cross))) / 2;
  return line(cross, middle, end(a, axis), b[axis]);
}

function spaced(own: FrameBox, others: FrameBox[], axis: Axis): Candidate[] {
  const cross = across(axis);
  const neighbours = others
    .filter((other) => overlaps(own, other, cross))
    .toSorted((a, b) => a[axis] - b[axis]);
  const candidates: Candidate[] = [];
  for (const [index, before] of neighbours.entries()) {
    const after = neighbours[index + 1];
    if (!after || !overlaps(before, after, cross)) continue;
    const gap = after[axis] - end(before, axis);
    if (gap <= 0) continue;

    const next = { ...own, [axis]: end(after, axis) + gap };
    const previous = { ...own, [axis]: before[axis] - gap - own[lengthOf(axis)] };
    candidates.push(
      {
        offset: next[axis] - own[axis],
        guides: [gapLine(before, after, axis), gapLine(after, next, axis)],
      },
      {
        offset: previous[axis] - own[axis],
        guides: [gapLine(previous, before, axis), gapLine(before, after, axis)],
      },
    );

    if (gap < own[lengthOf(axis)]) continue;
    const middle = { ...own, [axis]: end(before, axis) + (gap - own[lengthOf(axis)]) / 2 };
    candidates.push({
      offset: middle[axis] - own[axis],
      guides: [gapLine(before, middle, axis), gapLine(middle, after, axis)],
    });
  }
  return candidates;
}

export function snapFrames(
  own: FrameBox[],
  others: FrameBox[],
  lines: Guides | undefined,
  tolerance: number,
  only?: Axis,
) {
  const delta = { x: 0, y: 0 };
  const guides: Guide[] = [];
  for (const axis of ["x", "y"] as const) {
    if (only && only !== axis) continue;
    const candidates = own
      .flatMap((box) => [
        ...others.flatMap((other) => aligned(box, other, axis)),
        ...spaced(box, others, axis),
        ...(lines ? toGuides(box, lines, axis) : []),
      ])
      .filter(({ offset }) => Math.abs(offset) <= tolerance);
    const closest = candidates.toSorted((a, b) => Math.abs(a.offset) - Math.abs(b.offset))[0];
    if (!closest) continue;
    delta[axis] = closest.offset;
    guides.push(
      ...candidates
        .filter(({ offset }) => Math.abs(offset - closest.offset) < 0.1)
        .flatMap(({ guides }) => guides),
    );
  }
  return { ...delta, guides };
}
