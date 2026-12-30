// Keeps a listing of source lines true to the shop's file: a word that differs
// from the start is marked, and a line that moved slides to its place.
import { listMotion } from "@risinghq/ui/flip";
import { diffArrays } from "diff";
import { excerptOf, type SourceLine } from "./excerpt.ts";
import type { Playground } from "./playground.ts";

const GONE = "This line has left the file. Undo in the canvas brings it back.";

// A line, and the one it took the place of when it was not there at the start.
type Drawn = SourceLine & { was?: string };

const wordsIn = (text: string) => text.split(/(\s+|["<>;])/);

function marked(word: string) {
  const mark = document.createElement("mark");
  mark.dataset.enter = "scale";
  mark.append(word);

  return mark;
}

function wordsOf({ text, was }: Drawn): (string | Node)[] {
  if (was === undefined) return [text];

  const parts = diffArrays(wordsIn(was), wordsIn(text))
    .filter(({ removed }) => !removed)
    .map(({ added, value }) => ({ isNew: added, words: value.join("") }));

  // New words in a row are one mark, with the spaces between them.
  const joined = parts.reduce<typeof parts>((done, part, index) => {
    const last = done.at(-1);
    const isBetween = !part.words.trim() && Boolean(parts[index + 1]?.isNew);

    if (last?.isNew && (part.isNew || isBetween)) last.words += part.words;
    else done.push(part);

    return done;
  }, []);

  return joined.map(({ isNew, words }) => (isNew && words.trim() ? marked(words) : words));
}

// Says of each line which one of the start it took the place of.
function against(start: SourceLine[], now: SourceLine[]): Drawn[] {
  const parts = diffArrays(
    start.map(({ text }) => text),
    now.map(({ text }) => text),
  );
  const left = parts.filter(({ removed }) => removed).flatMap(({ value }) => value);
  const isNew = parts
    .filter(({ removed }) => !removed)
    .flatMap(({ added, value }) => value.map(() => added));

  return now.map((line, index) =>
    isNew[index] ? { ...line, was: left.shift() ?? "" } : { ...line },
  );
}

const rowText = (row: Element) => row.querySelector("code")!.textContent;

function newRow() {
  const row = document.createElement("li");
  row.append(document.createElement("span"), document.createElement("code"));

  return row;
}

// A line keeps its row, so the row can slide. A line whose words changed takes
// a row no other line claims.
function rowsFor(lines: Drawn[], rows: Element[]): Element[] {
  const free = new Set(rows);
  const take = (row: Element | undefined) => {
    if (row) free.delete(row);

    return row;
  };
  const same = lines.map(({ text }) => take([...free].find((row) => rowText(row) === text)));

  return same.map((row) => row ?? take([...free][0]) ?? newRow());
}

function fill(row: Element, line: Drawn) {
  row.querySelector("span")!.textContent = String(line.number);
  row.toggleAttribute("data-new", line.was !== undefined);

  // A mark drawn again would enter again.
  if (rowText(row) !== line.text) row.querySelector("code")!.replaceChildren(...wordsOf(line));
}

export function keepListings(shop: Playground) {
  for (const listing of document.querySelectorAll<HTMLElement>(".listing")) {
    keepListing(listing, shop);
  }
}

function keepListing(listing: HTMLElement, shop: Playground) {
  const { file, from, lines } = listing.dataset;
  const read = () => excerptOf(shop.read(file!), from!, Number(lines));
  const start = read();

  shop.onWrite(() => {
    const now = read();
    const shown = now.length > 0 ? now : [{ number: start[0]!.number, text: GONE }];
    const drawn = against(start, shown);
    const rows = rowsFor(drawn, [...listing.children]);

    rows.forEach((row, index) => fill(row, drawn[index]!));
    if (rows.some((row, index) => listing.children[index] !== row))
      listing.replaceChildren(...rows);
    while (listing.children.length > rows.length) listing.lastElementChild!.remove();
  });

  listMotion(listing, { movement: [] });
}
