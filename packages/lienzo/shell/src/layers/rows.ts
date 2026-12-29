import { parseLocation } from "../../../src/source/location.ts";
import { keyOf, type Layer } from "../state/layers.ts";
import type { Target } from "../state/selection.ts";

// One line of the tree, as it is drawn.
export type RowData = {
  key: string;
  target: Target;
  tag: string;
  text: string;
  depth: number;
  // The component whose file the element starts, when no row above names it.
  component: string | undefined;
  isParent: boolean;
};

const fileOf = (at: string) => (at === "" ? "" : parseLocation(at).file);

// What people call the component a file holds: `Card` for `src/Card.tsx`, and
// the folder's name for an `index`, unless it is the router's own `pages`.
function componentOf(file: string): string {
  const [name = "", folder = ""] = file.split("/").toReversed();
  const stem = name.replace(/\.\w+$/, "");

  return stem === "index" && folder && folder !== "pages" ? folder : stem;
}

const isAlike = (one: RowData, other: RowData) =>
  one.key === other.key &&
  one.tag === other.tag &&
  one.text === other.text &&
  one.depth === other.depth &&
  one.component === other.component &&
  one.isParent === other.isParent;

// The rows of a tree from top to bottom, without what is under a closed one. A
// row like one of `before` is that same object, so the list keeps its nodes
// when the page sends its whole tree again.
export function rowsOf(
  layers: Layer[],
  isOpen: (key: string) => boolean,
  before: RowData[],
): RowData[] {
  const known = new Map(before.map((row) => [row.key, row]));
  const rows: RowData[] = [];

  function add({ target, tag, text, children }: Layer, depth: number, above: string[]) {
    const file = fileOf(target.at);
    const isNew = file !== "" && !above.includes(file);
    const row: RowData = {
      key: keyOf(target),
      target,
      tag,
      text,
      depth,
      component: isNew ? componentOf(file) : undefined,
      isParent: children.length > 0,
    };

    const same = known.get(row.key);
    rows.push(same && isAlike(same, row) ? same : row);

    if (!isOpen(row.key)) return;
    const files = isNew ? [...above, file] : above;
    for (const child of children) add(child, depth + 1, files);
  }

  for (const layer of layers) add(layer, 0, []);

  return rows;
}
