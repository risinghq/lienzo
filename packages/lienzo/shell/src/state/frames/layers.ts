import { createSignal } from "solid-js";
import type { PageLayer } from "../../../../src/bridge/protocol.ts";
import { fileOf } from "../../../../src/source/location.ts";
import { ask } from "./bridge.ts";
import { documents, frames, type Frame } from "./frames.ts";
import { isSame, selected, selectedFrames, type Target } from "./selection.ts";
import { perFrame } from "../lib/told.ts";

export type Layer = { target: Target; tag: string; text: string; children: Layer[] };

export const [isSearchingLayers, setIsSearchingLayers] = createSignal(false);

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
  return selected()?.frame ?? selectedFrames().at(-1) ?? frames[0]?.id;
}

export function layersOf(frame: string): Layer[] {
  return treeOf(frame) ?? [];
}

// Whether the page has told its layers, if only that it has none.
export const knowsLayers = (frame: string) => treeOf(frame) !== undefined;

// One frame of each page on the canvas, since frames on one page have the same
// layers. The page being worked on comes first, in the frame it is worked on. A
// frame that shows a picture has none to search, and asking would start it.
export function framesToSearch(): Frame[] {
  const current = layerFrame();
  const ordered = frames
    .filter(({ id }) => documents.has(id))
    .toSorted((a, b) => Number(b.id === current) - Number(a.id === current));

  return [...Map.groupBy(ordered, ({ path }) => path).values()].map(([first]) => first!);
}

export async function readLayers(frame: string): Promise<Layer[]> {
  const page = await ask(frame, "layers", {});

  return page.map((layer) => layerOf(frame, layer));
}

// The source files that draw a frame's page.
export function filesOn(frame: string): string[] {
  const files = new Set<string>();
  const add = ({ target, children }: Layer) => {
    if (target.at !== "") files.add(fileOf(target.at));
    children.forEach(add);
  };
  layersOf(frame).forEach(add);

  return [...files];
}

export function pathTo(layers: Layer[], target: Target): Layer[] {
  for (const layer of layers) {
    if (isSame(layer.target, target)) return [layer];

    const below = pathTo(layer.children, target);
    if (below.length > 0) return [layer, ...below];
  }

  return [];
}

export function keyOf(target: Target): string {
  return `${target.frame} ${target.at} ${target.index}`;
}
