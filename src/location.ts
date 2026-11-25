import type { Position } from "./jsx.ts";

// Where an element's opening tag starts: `src/App.tsx:12:5`. The path is
// relative to the project root and uses forward slashes.
export type Location = Position & { file: string };

export const ATTRIBUTE = "data-lz";

export function formatLocation(at: Location): string {
  return `${at.file}:${at.line}:${at.column}`;
}

export function parseLocation(text: string): Location {
  const match = /^(.+):(\d+):(\d+)$/.exec(text);
  if (!match) throw new Error(`"${text}" is not a location; expected file:line:column`);
  return { file: match[1]!, line: Number(match[2]), column: Number(match[3]) };
}
