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

// Lines and columns count from 1, columns in UTF-16 units, as editors do.
export function positionOf(source: string, offset: number): Position {
  const before = source.slice(0, offset);
  const line = before.split("\n").length;

  return { line, column: offset - before.lastIndexOf("\n") };
}

export function offsetOf(source: string, at: Position): number {
  const lines = source.split("\n");

  let offset = 0;
  for (let index = 0; index < at.line - 1; index++) {
    offset += (lines[index]?.length ?? 0) + 1;
  }

  return offset + at.column - 1;
}
