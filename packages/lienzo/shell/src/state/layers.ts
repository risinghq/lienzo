import { createSignal } from "solid-js";
import { ATTRIBUTE } from "../../../src/protocol.ts";
import { documents, frames } from "./frames.ts";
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

// A hot reload rewrites many nodes at once; one rebuild per animation frame
// is enough.
let pending = false;

function changed() {
  if (pending) return;
  pending = true;

  requestAnimationFrame(() => {
    pending = false;
    setChanges(0);
  });
}

// Follows a loaded page's nodes until the frame loads another page.
export function watchPage(page: Document) {
  new MutationObserver(changed).observe(page.documentElement, {
    childList: true,
    subtree: true,
    attributeFilter: [ATTRIBUTE, "class"],
  });
  changed();
}

// The frame whose page the tree shows: the selection's, or the first one.
export function layerFrame(): string | undefined {
  return selected()?.frame ?? frames[0]?.id;
}

export function layersOf(frame: string): Layer[] {
  changes();

  const page = documents.get(frame)?.contentDocument;
  if (!page?.body) return [];

  const roots: Layer[] = [];
  const built = new Map<Element, Layer>();
  const counts = new Map<string, number>();

  for (const node of page.body.querySelectorAll(`[${ATTRIBUTE}]`)) {
    const at = node.getAttribute(ATTRIBUTE) ?? "";
    const index = counts.get(at) ?? 0;
    counts.set(at, index + 1);

    const layer: Layer = { target: { frame, at, index }, tag: node.localName, children: [] };
    built.set(node, layer);

    // Document order puts every ancestor in `built` before its descendants.
    const parent = node.parentElement?.closest(`[${ATTRIBUTE}]`);
    const siblings = (parent && built.get(parent)?.children) || roots;
    siblings.push(layer);
  }

  return roots;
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
