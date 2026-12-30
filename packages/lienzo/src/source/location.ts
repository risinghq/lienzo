export type Position = { line: number; column: number };

// Where an element's opening tag starts: `src/App.tsx:12:5`. The path is
// relative to the project root and uses forward slashes.
export type Location = Position & { file: string };

export function formatLocation(at: Location): string {
  return `${at.file}:${at.line}:${at.column}`;
}

export function parseLocation(text: string): Location {
  const match = /^(.+):(\d+):(\d+)$/.exec(text);
  if (!match) throw new Error(`"${text}" is not a location; expected file:line:column`);
  return { file: match[1]!, line: Number(match[2]), column: Number(match[3]) };
}

// An element whatever the text of its file is now: `src/App.tsx#k3f9a2`. The
// key is the one `identity` gives the element, which it keeps through edits.
export type Id = { file: string; key: string };

export const formatId = ({ file, key }: Id) => `${file}#${key}`;

// What names an element to a command: its id, or its location.
export function parseAddress(text: string): Id | Location {
  const match = /^(.+)#([0-9a-z]+)$/.exec(text);

  return match ? { file: match[1]!, key: match[2]! } : parseLocation(text);
}

export const fileOf = (at: string) => parseAddress(at).file;

// Lines and columns count from 1, columns in UTF-16 units, as editors do.
export function positionOf(source: string, offset: number): Position {
  const before = source.slice(0, offset);
  const line = before.split("\n").length;

  return { line, column: offset - before.lastIndexOf("\n") };
}

// `positionOf` for many offsets of one source, which it reads once.
export function positionsIn(source: string): (offset: number) => Position {
  const starts = [0];
  for (let at = source.indexOf("\n"); at >= 0; at = source.indexOf("\n", at + 1)) {
    starts.push(at + 1);
  }

  return (offset) => {
    let low = 0;
    let high = starts.length;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (starts[middle]! <= offset) low = middle;
      else high = middle;
    }

    return { line: low + 1, column: offset - starts[low]! + 1 };
  };
}

export function offsetOf(source: string, at: Position): number {
  const lines = source.split("\n");

  let offset = 0;
  for (let index = 0; index < at.line - 1; index++) {
    offset += (lines[index]?.length ?? 0) + 1;
  }

  return offset + at.column - 1;
}
