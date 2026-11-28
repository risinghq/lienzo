import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import type { PageLayer } from "../../../src/bridge/protocol.ts";
import { frames } from "./frames.ts";
import { selected, type Target } from "./selection.ts";

// One stamped node of a page and the stamped nodes nearest below it. Nodes
// the source does not stamp, such as a component's own wrapper, are skipped.
export type Layer = { target: Target; tag: string; children: Layer[] };

// Bumped when any frame's page loads, changes its nodes or changes a node's
// class, so the tree is built again and a node and its rules are looked up
// again. A CSS module's class names hash its content: after an edit, the hot
// update swaps the stylesheet first and renames the class later.
const [changes, setChanges] = createSignal(0, { equals: false });
export const pageChanges = changes;

export function pageChanged() {
  setChanges(0);
}

const [trees, setTrees] = createStore<Record<string, Layer[]>>({});

function layerOf(frame: string, page: PageLayer): Layer {
  return {
    target: { frame, ...page.ref },
    tag: page.tag,
    children: page.children.map((child) => layerOf(frame, child)),
  };
}

export function setLayers(frame: string, tree: PageLayer[]) {
  setTrees(
    frame,
    tree.map((page) => layerOf(frame, page)),
  );
}

// The frame whose page the tree shows: the selection's, or the first one.
export function layerFrame(): string | undefined {
  return selected()?.frame ?? frames[0]?.id;
}

export function layersOf(frame: string): Layer[] {
  return trees[frame] ?? [];
}

// The layers from a root down to the target's, or none when no layer holds it.
export function pathTo(layers: Layer[], target: Target): Layer[] {
  for (const layer of layers) {
    if (sameTarget(layer.target, target)) return [layer];

    const below = pathTo(layer.children, target);
    if (below.length > 0) return [layer, ...below];
  }

  return [];
}

export function keyOf(target: Target): string {
  return `${target.frame} ${target.at} ${target.index}`;
}

export function sameTarget(a: Target | undefined, b: Target | undefined): boolean {
  return a !== undefined && b !== undefined && keyOf(a) === keyOf(b);
}
