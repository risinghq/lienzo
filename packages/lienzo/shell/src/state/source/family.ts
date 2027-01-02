import { layersOf, pathTo, type Layer } from "../frames/layers.ts";
import { selected, setSelected } from "../frames/selection.ts";
import { writeSelected } from "./typing.ts";

// The selected layer and the ones above it, the outermost first.
function line(): Layer[] {
  const target = selected();

  return target ? pathTo(layersOf(target.frame), target) : [];
}

function choose(layer: Layer | undefined) {
  if (layer) setSelected(layer.target);
}

export const toParent = () => choose(line().at(-2));

// What an element holds is its first child, or its text.
export function enter() {
  const child = line().at(-1)?.children[0];
  if (child) choose(child);
  else writeSelected();
}

// Past the last sibling comes the first.
export function toSibling(step: 1 | -1) {
  const path = line();
  const own = path.at(-1);
  if (!own) return;

  const siblings = path.at(-2)?.children ?? layersOf(own.target.frame);
  const index = siblings.indexOf(own) + step;
  choose(siblings.at(index % siblings.length));
}
