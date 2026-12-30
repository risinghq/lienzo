type Span = { start: number; end: number };

// Text to write in place of what stands from `start` to `end`.
export type Put = Span & { text: string };

export type Spliced = {
  code: string;

  // Where each text put in starts in the new code.
  starts: number[];

  // Where an offset the edit left alone is in the new code.
  at(offset: number): number;
};

// The source without the cuts and with the texts put in. A put may touch a cut
// and never stands in one.
export function splice(source: string, cuts: Span[], puts: Put[] = []): Spliced {
  const removed = cuts.map(({ start, end }) => ({ start, end, text: "" }));
  const edits = [...puts, ...removed].toSorted((one, other) => one.start - other.start);

  const starts = new Map<Put, number>();
  let code = "";
  let from = 0;
  for (const edit of edits) {
    code += source.slice(from, edit.start);
    starts.set(edit, code.length);
    code += edit.text;
    from = edit.end;
  }
  code += source.slice(from);

  return {
    code,
    starts: puts.map((put) => starts.get(put)!),
    at: (offset) =>
      edits
        .filter(({ end }) => end <= offset)
        .reduce((moved, { start, end, text }) => moved + text.length - (end - start), offset),
  };
}

// Texts in a row, and where each starts in it.
export function rowOf(texts: string[], gap: string): { text: string; starts: number[] } {
  const starts: number[] = [];
  let text = "";
  for (const each of texts) {
    if (starts.length > 0) text += gap;
    starts.push(text.length);
    text += each;
  }

  return { text, starts };
}
