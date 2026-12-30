// The source text the readings of one kind are kept for, in characters. A
// syntax tree weighs some tens of times its text.
const KEPT = 2_000_000;

// The texts of one file worth keeping: the one on disk, the one an edit is
// writing, and the one an undo returns to.
const TEXTS = 3;

type Reading<Value> = { source: string; value: Value };

// Reads each text of a file once. A command reads the project afresh, and
// nearly every file still holds the text the last command parsed. Callers share
// the value, so nothing may change it. A reading that throws is not kept.
export function held<Value>(
  read: (file: string, source: string) => Value,
): (file: string, source: string) => Value {
  // The file read last stands last.
  const files = new Map<string, Reading<Value>[]>();
  let size = 0;

  function drop(readings: Reading<Value>[]): void {
    for (const { source } of readings) size -= source.length;
  }

  return (file, source) => {
    const readings = files.get(file) ?? [];
    const known = readings.find((one) => one.source === source);
    const reading = known ?? { source, value: read(file, source) };
    if (!known) size += source.length;

    const latest = [reading, ...readings.filter((one) => one !== reading)];
    drop(latest.splice(TEXTS));
    files.delete(file);
    files.set(file, latest);

    for (const [oldest, texts] of files) {
      if (size <= KEPT || oldest === file) break;
      files.delete(oldest);
      drop(texts);
    }

    return reading.value;
  };
}
