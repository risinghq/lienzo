import { PROPS_USAGE, USAGE } from "../protocol.ts";

// A tag whose place only a stack of the server's says, a frame a line.
type Called = { name?: string; debugStack?: Error };

// The part of a React fiber this reads. React keeps two of each, and swaps them
// as it draws.
export type Fiber = {
  type: unknown;
  memoizedProps: unknown;
  alternate: Fiber | null;
  return: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
  stateNode: unknown;
  _debugStack?: Error | null;
  // The server components that drew the fiber, the outermost first.
  _debugInfo?: Called[] | null;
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
export function fibersOver(node: Element): Fiber[] {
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

// The mark on a component's props: the location of its tag and the version of
// the file. React 18 copies the props without it, and lienzo's JSX runtime
// keeps it beside them.
export function markOf(props: unknown): [string, string] | undefined {
  if (typeof props !== "object" || props === null) return undefined;

  const beside = (globalThis as Record<symbol, unknown>)[Symbol.for(PROPS_USAGE)];
  const mark =
    (props as Record<symbol, unknown>)[usage] ??
    (beside instanceof WeakMap ? beside.get(props) : undefined);

  return Array.isArray(mark) ? (mark as [string, string]) : undefined;
}
