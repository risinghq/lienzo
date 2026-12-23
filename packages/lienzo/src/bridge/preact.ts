// The part of a Preact node this reads, under the names its builds give them:
// the children, the page's node and the parent.
type VNode = {
  type: unknown;
  props: unknown;
  __k: (VNode | null)[] | null;
  __e: Node | null;
  __: VNode | null;
};

function vnodeOf(from: VNode, node: Element): VNode | undefined {
  if (typeof from.type === "string" && from.__e === node) return from;

  for (const child of from.__k ?? []) {
    const found = child && vnodeOf(child, node);
    if (found) return found;
  }

  return undefined;
}

// The props of the components over a node, the nearest first. Preact keeps the
// tree it drew on the element it drew into, and nothing on the nodes.
export function propsOver(node: Element): unknown[] {
  for (let holder = node.parentNode; holder; holder = holder.parentNode) {
    const root = (holder as { __k?: VNode }).__k;
    if (!root) continue;

    const props: unknown[] = [];
    for (let one = vnodeOf(root, node) ?? null; one; one = one.__) {
      if (typeof one.type === "function") props.push(one.props);
    }

    return props;
  }

  return [];
}
