import type { Moved } from "../protocol.ts";
import { formatLocation, offsetOf, parseLocation, positionOf } from "../source/location.ts";
import type { Change } from "./project.ts";

function commonSuffix(a: string, b: string): number {
  const most = Math.min(a.length, b.length);
  let length = 0;
  while (length < most && a[a.length - 1 - length] === b[b.length - 1 - length]) length++;

  return length;
}

function commonPrefix(a: string, b: string, most: number): number {
  let length = 0;
  while (length < most && a[length] === b[length]) length++;

  return length;
}

// Where a change leaves an offset, or null when it rewrote the text there. The
// end is matched first: after a removed or inserted sibling, the elements that
// follow it moved, though their text can start like the sibling's.
function offsetAfter({ before, after }: Change, offset: number): number | null {
  const suffix = commonSuffix(before, after);
  if (offset >= before.length - suffix) return offset + after.length - before.length;

  const prefix = commonPrefix(before, after, Math.min(before.length, after.length) - suffix);

  return offset < prefix ? offset : null;
}

// The first offset a structure edit can move. The text alone does not tell which
// of two equal siblings was copied.
function structureStart({ before, after, at }: Change): number {
  if (!at) return 0;

  const start = offsetOf(before, parseLocation(at.before));

  return at.after === null ? start : Math.min(start, offsetOf(after, parseLocation(at.after)));
}

function placeAfter(change: Change, at: string): string | null {
  const { file, ...position } = parseLocation(at);
  if (change.file !== file) return at;
  // A structure edit names the place itself.
  if (change.at?.before === at) return change.at.after;

  const from = offsetOf(change.before, position);
  if (from < structureStart(change)) return at;

  const offset = offsetAfter(change, from);

  return offset === null ? null : formatLocation({ file, ...positionOf(change.after, offset) });
}

// Where each location is once the changes are made, in order.
export function movedBy(changes: Change[], locations: string[]): Moved[] {
  return locations.map((from) => ({
    from,
    to: changes.reduce<string | null>((at, change) => at && placeAfter(change, at), from),
  }));
}

// The same moves as an undo makes them. An element the edit rewrote has no
// place to come back from.
export function movedBack(moved: Moved[]): Moved[] {
  return moved.flatMap(({ from, to }) => (to === null ? [] : [{ from: to, to: from }]));
}
