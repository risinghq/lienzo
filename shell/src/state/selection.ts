import { createSignal } from "solid-js";
import { ATTRIBUTE } from "../../../src/protocol.ts";
import { documents } from "./frames.ts";

// A node on a page. One source element can draw many nodes, so `at` names the
// element and `index` picks one of its nodes. Both survive a hot reload.
export type Target = { frame: string; at: string; index: number };

export const [selected, setSelected] = createSignal<Target>();
export const [hovered, setHovered] = createSignal<Target>();

function nodesOf(page: Document, at: string): Element[] {
  return [...page.querySelectorAll(`[${ATTRIBUTE}="${CSS.escape(at)}"]`)];
}

// The target under an event in a frame's page: the nearest stamped element.
export function targetOf(frame: string, event: Event): Target | undefined {
  const node = (event.target as Element | null)?.closest(`[${ATTRIBUTE}]`);
  const at = node?.getAttribute(ATTRIBUTE);
  if (!node || !at) return undefined;

  return { frame, at, index: nodesOf(node.ownerDocument, at).indexOf(node) };
}

// The node a target names, or nothing while its frame reloads.
export function nodeOf(target: Target): Element | undefined {
  const page = documents.get(target.frame)?.contentDocument;

  return page ? nodesOf(page, target.at)[target.index] : undefined;
}

// How many nodes the target's source element draws in its frame.
export function countOf(target: Target): number {
  const page = documents.get(target.frame)?.contentDocument;

  return page ? nodesOf(page, target.at).length : 0;
}
