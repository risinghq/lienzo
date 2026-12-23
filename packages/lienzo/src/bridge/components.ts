import { VUE_USAGE } from "../protocol.ts";
import { parseLocation } from "../source/location.ts";
import { placesOf, serverTags } from "./next.ts";
import { propsOver } from "./preact.ts";
import type { Usage } from "./protocol.ts";
import { fibersOver, markOf } from "./react.ts";

const usageOf = ([at, version]: [string, string]): Usage => ({ at, version });

// The component tags over a node that carry a mark, the nearest first.
function markedOver(node: Element): Usage[] {
  const props = [...fibersOver(node).map((fiber) => fiber.memoizedProps), ...propsOver(node)];

  return props.flatMap((one) => {
    const mark = markOf(one);
    return mark ? [usageOf(mark)] : [];
  });
}

// The outermost nodes the component tag at the location drew, in document order.
export function drawnBy(at: string, nodes: Iterable<Element>): Element[] {
  const drawn: Element[] = [];

  for (const node of nodes) {
    if (drawn.at(-1)?.contains(node)) continue;
    if (markedOver(node).some((one) => one.at === at) || vueDrew(at, node)) drawn.push(node);
  }

  return drawn.length > 0 ? drawn : svelteDrew(at, nodes);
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

// Svelte keeps on each node, while developing, the tags and blocks it is drawn
// by. The stamps that lienzo adds to a line push what follows them right, so the
// tag at a location is the first one there or after it on its line.
function svelteDrew(at: string, nodes: Iterable<Element>): Element[] {
  const { file, line, column } = parseLocation(at);
  let nearest = Number.POSITIVE_INFINITY;
  let drawn: Element[] = [];

  for (const node of nodes) {
    let meta = (node as { __svelte_meta?: { parent: Meta | null } }).__svelte_meta?.parent;

    for (; meta; meta = meta.parent) {
      const isHere = meta.type === "component" && meta.line === line && meta.file === file;
      if (!isHere || meta.column + 1 < column || meta.column > nearest) continue;

      if (meta.column < nearest) drawn = [];
      nearest = meta.column;
      if (!drawn.at(-1)?.contains(node)) drawn.push(node);
    }
  }

  return drawn;
}

// The component tags that drew a node, the nearest first. A component that
// hands its props on hands the mark on too, so each counts once. A tag that a
// server component wrote has no mark, and Next says where it is. Empty in a
// page neither React nor Preact draws.
export async function componentsOf(node: Element): Promise<Usage[]> {
  const over = fibersOver(node).map((fiber) => {
    const mark = typeof fiber.type === "string" ? undefined : markOf(fiber.memoizedProps);

    return { marked: mark ? [usageOf(mark)] : [], called: mark ? [] : serverTags(fiber) };
  });
  const places = await placesOf(over.flatMap(({ called }) => called)).catch(() => []);

  const usages = over.flatMap(({ marked, called }) => [
    ...marked,
    ...places.splice(0, called.length).flatMap((at) => (at ? [{ at }] : [])),
  ]);
  if (usages.length === 0) usages.push(...markedOver(node));

  return usages.filter(({ at }, index) => usages.findIndex((one) => one.at === at) === index);
}
