// The words that name a step in the history.
const LONGEST = 60;

// The first line of a text, cut to fit a row.
export function clipped(text: string): string {
  const [line = ""] = text.trim().split("\n");
  const letters = [...line.trim()];

  return letters.length > LONGEST
    ? `${letters
        .slice(0, LONGEST - 1)
        .join("")
        .trimEnd()}…`
    : line.trim();
}
