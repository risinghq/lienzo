import { formatLocation, offsetOf, parseLocation } from "../source/location.ts";
import { movedBy } from "./moved.ts";

// Above this many line pairs, the lines are not compared.
const MOST_PAIRS = 4_000_000;

// For each line of `before`, its line in `after`, or -1 when no equal line
// matches it in order.
function matchedLines(before: string[], after: string[]): number[] {
  const matched = before.map(() => -1);

  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    matched[start] = start;
    start++;
  }

  let end = 0;
  const most = Math.min(before.length, after.length) - start;
  while (end < most && before[before.length - 1 - end] === after[after.length - 1 - end]) {
    matched[before.length - 1 - end] = after.length - 1 - end;
    end++;
  }

  const rows = before.length - start - end;
  const columns = after.length - start - end;
  if (rows * columns > MOST_PAIRS) return matched;

  // `longest` holds the length of the longest common run of lines from each
  // pair on.
  const width = columns + 1;
  const longest = new Uint32Array((rows + 1) * width);
  for (let row = rows - 1; row >= 0; row--) {
    for (let column = columns - 1; column >= 0; column--) {
      longest[row * width + column] =
        before[start + row] === after[start + column]
          ? longest[(row + 1) * width + column + 1]! + 1
          : Math.max(longest[(row + 1) * width + column]!, longest[row * width + column + 1]!);
    }
  }

  let row = 0;
  let column = 0;
  while (row < rows && column < columns) {
    if (before[start + row] === after[start + column]) {
      matched[start + row++] = start + column++;
    } else if (longest[(row + 1) * width + column]! >= longest[row * width + column + 1]!) {
      row++;
    } else {
      column++;
    }
  }

  return matched;
}

// The place of a line that changed, among the new lines between its nearest
// matched neighbours: the only one of them that opens the same tag.
function changedLine(after: string[], matched: number[], line: number, tag: string) {
  const above = matched.slice(0, line).findLast((to) => to >= 0) ?? -1;
  const below = matched.slice(line + 1).find((to) => to >= 0) ?? after.length;
  const opens = new RegExp(`${RegExp.escape(tag)}(?![\\w.:-])`, "g");
  const found = after
    .slice(above + 1, below)
    .flatMap((text, at) =>
      [...text.matchAll(opens)].map(({ index }) => ({ line: above + 1 + at, column: index })),
    );

  return found.length === 1 ? found[0] : undefined;
}

// Where the element at a location of `before` is in `after`, or null when its
// tag cannot be told apart there. The edits between the two texts are not
// known: an agent or an editor made them.
export function placeIn(before: string, after: string, at: string): string | null {
  if (before === after) return at;

  const { file, line, column } = parseLocation(at);
  const direct = movedBy([{ file, before, after }], [at])[0]?.to;
  if (direct) return direct;

  const lines = after.split("\n");
  const matched = matchedLines(before.split("\n"), lines);
  const to = matched[line - 1] ?? -1;
  if (to >= 0) return formatLocation({ file, line: to + 1, column });

  const tag = /^<[\w.:-]+/.exec(before.slice(offsetOf(before, { line, column })))?.[0];
  const changed = tag && changedLine(lines, matched, line - 1, tag);

  return changed
    ? formatLocation({ file, line: changed.line + 1, column: changed.column + 1 })
    : null;
}
