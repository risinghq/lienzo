import { TAGS, VUE_USAGE } from "../protocol.ts";
import { placesOf, serverTags } from "./next.ts";
import { propsOver } from "./preact.ts";
import type { Usage } from "./protocol.ts";
import { fibersOver, markOf } from "./react.ts";
import { solidDrawn, solidOver } from "./solid.ts";

// The component tags over a node that carry a mark, the nearest first.
function markedOver(node: Element): string[] {
  const props = [...fibersOver(node).map((fiber) => fiber.memoizedProps), ...propsOver(node)];

  return props.flatMap((one) => markOf(one) ?? []);
}

// The outermost nodes the component tag at the address drew, in document order.
export function drawnBy(at: string, nodes: Iterable<Element>): Element[] {
  const drawn: Element[] = [];
  const bySolid = solidDrawn(at);

  for (const node of nodes) {
    if (drawn.at(-1)?.contains(node)) continue;
    if (
      bySolid.has(node) ||
      markedOver(node).includes(at) ||
      vueDrew(at, node) ||
      svelteDrew(at, node)
    ) {
      drawn.push(node);
    }
  }

  return drawn;
}

type Instance = { vnode: { props: Record<string, unknown> | null }; parent: Instance | null };

// Vue keeps on each node, while developing, the component that drew it.
function vueDrew(at: string, node: Element): boolean {
  let instance = (node as { __vueParentComponent?: Instance | null }).__vueParentComponent;

  for (; instance; instance = instance.parent) {
    if (instance.vnode.props?.[VUE_USAGE] === at) return true;
  }

  return false;
}

type Meta = { type: string; file: string; line: number; column: number; parent: Meta | null };
type SvelteTags = Record<string, Record<string, string>>;

// Svelte keeps on each node, while developing, the tags and blocks it is drawn
// by, each at its place in the compiled code. Its columns count from 0.
function svelteDrew(at: string, node: Element): boolean {
  const tags = (globalThis as Record<symbol, unknown>)[Symbol.for(TAGS)] as SvelteTags | undefined;
  let meta = (node as { __svelte_meta?: { parent: Meta | null } }).__svelte_meta?.parent;

  for (; meta; meta = meta.parent) {
    const { type, file, line, column } = meta;
    if (type === "component" && tags?.[file]?.[`${line}:${column + 1}`] === at) return true;
  }

  return false;
}

// The component tags that drew a node, the nearest first. A component that
// hands its props on hands the mark on too, so each counts once. A tag that a
// server component wrote has no mark, and Next says where it is. Empty in a
// page that React, Preact and Solid do not draw.
export async function componentsOf(node: Element): Promise<Usage[]> {
  const over = fibersOver(node).map((fiber) => {
    const mark = typeof fiber.type === "string" ? undefined : markOf(fiber.memoizedProps);

    return { marked: mark ? [mark] : [], called: mark ? [] : serverTags(fiber) };
  });
  const places = await placesOf(over.flatMap(({ called }) => called)).catch(() => []);

  const usages = over.flatMap(({ marked, called }) => [
    ...marked,
    ...places.splice(0, called.length).flatMap((at) => at ?? []),
  ]);
  if (usages.length === 0) usages.push(...markedOver(node), ...solidOver(node));

  return [...new Set(usages)].map((at) => ({ at }));
}
