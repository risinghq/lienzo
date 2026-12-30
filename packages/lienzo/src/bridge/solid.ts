import { SOLID_DRAWN } from "../protocol.ts";

// What a component tag of a Solid project returned, as lienzo's runtime keeps
// it. `isFlow` is set for Solid's own components, such as `Show`.
type Drawn = {
  at: string;
  order: number;
  value: unknown;
  read: (held: () => unknown) => unknown;
  isFlow: boolean;
};

const all = (): Drawn[] => [
  ...(((globalThis as Record<symbol, unknown>)[Symbol.for(SOLID_DRAWN)] as Set<Drawn>) ?? []),
];

function nodesIn(value: unknown, read: Drawn["read"]): Node[] {
  if (value instanceof Node) return [value];
  if (Array.isArray(value)) return value.flatMap((one) => nodesIn(one, read));

  return typeof value === "function" ? nodesIn(read(value as () => unknown), read) : [];
}

// A component returns nodes, or a function that gives the ones it shows now. The
// function throws while it waits for data.
function nodesOf({ value, read }: Drawn): Node[] {
  try {
    return nodesIn(value, read);
  } catch {
    return [];
  }
}

// The nodes that the component tag at an address drew.
export function solidDrawn(at: string): Set<Node> {
  return new Set(
    all()
      .filter((one) => one.at === at)
      .flatMap(nodesOf),
  );
}

// The component tags that drew a node, the nearest first. Of two that drew the
// same node, the one that ran last is the nearer.
export function solidOver(node: Element): string[] {
  const over = all().flatMap((one) => {
    const root = one.isFlow ? undefined : nodesOf(one).find((drawn) => drawn.contains(node));

    return root ? [{ ...one, root }] : [];
  });

  over.sort((one, other) => {
    if (one.root === other.root) return other.order - one.order;

    return one.root.contains(other.root) ? 1 : -1;
  });

  return over.map(({ at }) => at);
}
