import { layersOf, pathTo, type Layer } from "./layers.ts";
import { selected, setSelected } from "./selection.ts";

// The selected layer and the ones above it, the outermost first.
function line(): Layer[] {
  const target = selected();

  return target ? pathTo(layersOf(target.frame), target) : [];
}

function choose(layer: Layer | undefined) {
  if (layer) setSelected(layer.target);
}

export const toParent = () => choose(line().at(-2));

export const toChild = () => choose(line().at(-1)?.children[0]);

// Past the last sibling comes the first.
export function toSibling(step: 1 | -1) {
  const path = line();
  const own = path.at(-1);
  if (!own) return;

  const siblings = path.at(-2)?.children ?? layersOf(own.target.frame);
  const index = siblings.indexOf(own) + step;
  choose(siblings.at(index % siblings.length));
}
