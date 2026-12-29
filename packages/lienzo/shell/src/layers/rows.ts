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
  parent: string | undefined;
  position: number;
  siblings: number;
  matches: boolean;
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
  one.parent === other.parent &&
  one.position === other.position &&
  one.siblings === other.siblings &&
  one.matches === other.matches &&
  one.component === other.component &&
  one.isParent === other.isParent;

// The rows of a tree from top to bottom, without what is under a closed one. A
// row like one of `before` is that same object, so the list keeps its nodes
// when the page sends its whole tree again.
export function rowsOf(
  layers: Layer[],
  isOpen: (key: string) => boolean,
  before: RowData[],
  search: string,
): RowData[] {
  const query = search.trim().toLowerCase();
  const known = new Map(before.map((row) => [row.key, row]));
  const rows: RowData[] = [];

  function add(layer: Layer, depth: number, above: string[], parent?: string): RowData | undefined {
    const { target, tag, text, children } = layer;
    const file = fileOf(target.at);
    const isNew = file !== "" && !above.includes(file);
    const row: RowData = {
      key: keyOf(target),
      target,
      tag,
      text,
      depth,
      parent,
      position: 0,
      siblings: 0,
      matches: [tag, text, componentOf(file), file].some((value) =>
        value.toLowerCase().includes(query),
      ),
      component: isNew ? componentOf(file) : undefined,
      isParent: children.length > 0,
    };

    const start = rows.length;
    rows.push(row);

    if (query || isOpen(row.key)) {
      const files = isNew ? [...above, file] : above;
      const kept = addSiblings(children, depth + 1, files, row.key);
      if (query) row.isParent = kept > 0;
    }

    if (!row.matches && rows.length === start + 1) {
      rows.pop();
      return;
    }

    return row;
  }

  function addSiblings(layers: Layer[], depth: number, above: string[], parent?: string) {
    const siblings = layers.flatMap((layer) => add(layer, depth, above, parent) ?? []);
    siblings.forEach((row, index) => {
      row.position = index + 1;
      row.siblings = siblings.length;
    });

    return siblings.length;
  }

  addSiblings(layers, 0, []);

  return rows.map((row) => {
    const same = known.get(row.key);
    return same && isAlike(same, row) ? same : row;
  });
}
