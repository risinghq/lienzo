// Draws the lines a change wrote, with the words that differ marked.
import { diffArrays } from "diff";
import type { Line } from "./playground.ts";

// More than a screen of lines says no more than their count.
const MOST_LINES = 8;

const wordsIn = (text: string) => text.trim().split(/(\s+|["<>])/);

function element(tag: string, className: string, ...content: (string | Node)[]) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...content);

  return node;
}

// The words of a line. Those its counterpart does not have are marked.
function wordsOf(line: Line, other: Line | undefined): (string | Node)[] {
  if (!other) return [line.text.trim()];

  return diffArrays(wordsIn(other.text), wordsIn(line.text))
    .filter(({ removed }) => !removed)
    .map(({ added, value }) => {
      const words = value.join("");

      return added && words.trim() ? element("mark", "", words) : words;
    });
}

// The line that took its place, or that it took the place of: the one as far
// into the lines of the other kind of its file.
function counterpart(lines: Line[], line: Line): Line | undefined {
  const near = lines.filter(({ file }) => file === line.file);
  const own = near.filter(({ kind }) => kind === line.kind);
  const others = near.filter(({ kind }) => kind !== line.kind);

  return own.length === others.length ? others[own.indexOf(line)] : undefined;
}

export function drawLines(host: HTMLElement, lines: Line[]) {
  const shown = lines.slice(0, MOST_LINES);

  const drawn = shown.flatMap((line, index) => {
    const row = element("code", `diff-${line.kind}`, ...wordsOf(line, counterpart(lines, line)));
    const isFirst = shown[index - 1]?.file !== line.file;

    return isFirst ? [element("p", "diff-file", `${line.file}:${line.number}`), row] : [row];
  });

  const more = lines.length - shown.length;
  if (more > 0) drawn.push(element("p", "diff-said", `and ${more} more lines`));

  host.replaceChildren(...drawn);
}

export function say(host: HTMLElement, text: string) {
  host.replaceChildren(element("p", "diff-said", text));
}
