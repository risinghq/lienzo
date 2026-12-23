import { USAGE, VUE_USAGE } from "../protocol.ts";
import { parseLocation } from "../source/location.ts";
import type { Usage } from "./protocol.ts";

// The part of a React fiber this reads. React keeps two of each, and swaps them
// as it draws.
type Fiber = {
  type: unknown;
  memoizedProps: unknown;
  alternate: Fiber | null;
  return: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
  stateNode: unknown;
};

const KEY = "__reactFiber$";
const usage = Symbol.for(USAGE);

function fiberOf(node: Element): Fiber | undefined {
  const key = Object.keys(node).find((name) => name.startsWith(KEY));

  return key === undefined ? undefined : (node as unknown as Record<string, Fiber>)[key];
}

function childNamed(parent: Fiber, wanted: Fiber): Fiber | undefined {
  for (let child = parent.child; child; child = child.sibling) {
    if (child === wanted || child === wanted.alternate) return child;
  }

  return undefined;
}

// The fibers over a node as React last drew them, the node's own first. A node
// keeps the fiber it was made with, which can be the one of the pair that is
// out of date, so the path goes down again from the root React shows.
function drawnPath(node: Element): Fiber[] {
  const path: Fiber[] = [];
  for (let fiber = fiberOf(node) ?? null; fiber; fiber = fiber.return) path.unshift(fiber);

  const root = path[0]?.stateNode as { current?: Fiber } | null | undefined;
  const drawn = root?.current ? [root.current] : [];

  for (const wanted of path.slice(1)) {
    const next = drawn[0] && childNamed(drawn[0], wanted);
    if (!next) return [];
    drawn.unshift(next);
  }

  return drawn;
}

// The outermost nodes the component tag at the location drew, in document order.
export function drawnBy(at: string, nodes: Iterable<Element>): Element[] {
  const drawn: Element[] = [];

  for (const node of nodes) {
    if (drawn.at(-1)?.contains(node)) continue;
    if (componentsOf(node).some((one) => one.at === at) || vueDrew(at, node)) drawn.push(node);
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
// hands its props on hands the mark on too, so each counts once. Empty in a
// page React does not draw.
export function componentsOf(node: Element): Usage[] {
  const found = new Map<string, Usage>();

  for (const { type, memoizedProps } of drawnPath(node)) {
    if (typeof type === "string" || typeof memoizedProps !== "object") continue;

    const mark = (memoizedProps as Record<symbol, unknown> | null)?.[usage];
    if (!Array.isArray(mark)) continue;

    const [at, version] = mark as [string, string];
    if (!found.has(at)) found.set(at, { at, version });
  }

  return [...found.values()];
}
