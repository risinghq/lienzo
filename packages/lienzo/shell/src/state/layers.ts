import { createSignal } from "solid-js";
import type { PageLayer } from "../../../src/bridge/protocol.ts";
import { parseLocation } from "../../../src/source/location.ts";
import { frames } from "./frames.ts";
import { selected, type Target } from "./selection.ts";
import { perFrame } from "./told.ts";

export type Layer = { target: Target; tag: string; text: string; children: Layer[] };

const [changes, setChanges] = createSignal(0, { equals: false });
export const pageChanges = changes;

export function pageChanged() {
  setChanges(0);
}

const [treeOf, setTree] = perFrame<Layer[]>();

function layerOf(frame: string, page: PageLayer): Layer {
  return {
    target: { frame, ...page.ref },
    tag: page.tag,
    text: page.text,
    children: page.children.map((child) => layerOf(frame, child)),
  };
}

export function setLayers(frame: string, tree: PageLayer[]) {
  setTree(
    frame,
    tree.map((page) => layerOf(frame, page)),
  );
}

export function forgetLayers(frame: string) {
  setTree(frame, undefined);
}

export function layerFrame(): string | undefined {
  return selected()?.frame ?? frames[0]?.id;
}

export function layersOf(frame: string): Layer[] {
  return treeOf(frame) ?? [];
}

// The source files that draw a frame's page.
export function filesOn(frame: string): string[] {
  const files = new Set<string>();
  const add = ({ target, children }: Layer) => {
    if (target.at !== "") files.add(parseLocation(target.at).file);
    children.forEach(add);
  };
  layersOf(frame).forEach(add);

  return [...files];
}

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
