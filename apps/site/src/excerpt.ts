// Some lines of a source file, as the page lists them. The build writes them
// into the page, and the page draws them again as the file changes.
export type SourceLine = { number: number; text: string };

const depthOf = (text: string) => text.search(/\S/);

// The lines from the one that holds `from`, without the indentation they
// share. None when no line holds it.
export function excerptOf(source: string, from: string, count: number): SourceLine[] {
  const whole = source.split("\n");
  const start = whole.findIndex((line) => line.includes(from));
  if (start < 0) return [];

  const lines = whole.slice(start, start + count);
  const depth = Math.min(...lines.filter((line) => line.trim()).map(depthOf));

  return lines.map((line, index) => ({ number: start + index + 1, text: line.slice(depth) }));
}
