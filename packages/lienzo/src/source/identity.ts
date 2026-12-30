import type { Element } from "./language.ts";

// What a structure edit says of an element it moved, removed or made. `from` is
// where the element started in the old text, absent for a new one. `to` is where
// it starts in the new text, absent for one the edit removed.
export type Trace = { from?: number; to?: number };

// A text of a file and its elements, in source order.
export type Reading = { source: string; elements: Element[] };

type Node = {
  index: number;
  name: string;
  start: number;
  end: number;
  parent?: Node;
  children: Node[];

  // The other text's node that is the same element.
  match?: Node;

  // Whether the edit made or removed the element, so it has no match.
  settled?: boolean;

  // The opening tag, and the whole element, without whitespace.
  opening: string;
  whole(): string;
};

type Tree = { source: string; top: Node[]; all: Node[] };

const bare = (text: string) => text.replace(/\s+/g, "");

function treeOf({ source, elements }: Reading): Tree {
  const top: Node[] = [];
  const open: Node[] = [];

  const all = elements.map((element, index) => {
    const { name, start, nameEnd, end } = element;
    const openingEnd = Math.max(nameEnd, ...element.attributes.map((one) => one.end));
    let whole: string | undefined;
    const node: Node = {
      index,
      name,
      start,
      end,
      children: [],
      opening: bare(source.slice(start, openingEnd)),
      whole: () => (whole ??= bare(source.slice(start, end))),
    };

    while (open.length > 0 && open.at(-1)!.end <= start) open.pop();
    node.parent = open.at(-1);
    (node.parent?.children ?? top).push(node);
    open.push(node);

    return node;
  });

  return { source, top, all };
}

const isFree = (node: Node) => !node.match && !node.settled;

function pair(old: Node, now: Node): void {
  old.match = now;
  now.match = old;
}

// Pairs two elements and what they hold, place by place.
function pairWhole(old: Node, now: Node): void {
  if (isFree(old) && isFree(now)) pair(old, now);
  for (const [index, child] of old.children.entries()) {
    const other = now.children[index];
    if (other) pairWhole(child, other);
  }
}

function commonPrefix(a: string, b: string, most: number): number {
  let length = 0;
  while (length < most && a[length] === b[length]) length++;

  return length;
}

function commonSuffix(a: string, b: string, most: number): number {
  let length = 0;
  while (length < most && a[a.length - 1 - length] === b[b.length - 1 - length]) length++;

  return length;
}

// The text an edit left alone, at the start and at the end of the file. An edit
// that says what it did bounds both: the text alone does not tell which of two
// equal siblings was copied, moved or removed.
function untouched(old: Tree, now: Tree, moved: Node[], made: Node[]) {
  const starts = [...moved, ...made].map(({ start }) => start);
  const prefix = commonPrefix(
    old.source,
    now.source,
    Math.min(old.source.length, now.source.length, ...starts),
  );

  const suffix = commonSuffix(
    old.source,
    now.source,
    Math.min(
      old.source.length - Math.max(prefix, ...moved.map(({ end }) => end)),
      now.source.length - Math.max(prefix, ...made.map(({ end }) => end)),
    ),
  );

  return { prefix, suffix };
}

// Pairs the elements that stand whole in the text the edit left alone.
function pairUntouched(old: Tree, now: Tree, prefix: number, suffix: number): void {
  const shift = now.source.length - old.source.length;
  const starting = new Map(now.all.map((node) => [node.start, node]));

  for (const node of old.all) {
    const isBefore = node.end <= prefix;
    if (!isBefore && node.start < old.source.length - suffix) continue;

    const other = starting.get(isBefore ? node.start : node.start + shift);
    if (other && isFree(node) && isFree(other)) pair(node, other);
  }
}

// Pairs, in order, the free elements of two lists that `keyOf` calls equal.
function pairAlike(
  old: Node[],
  now: Node[],
  keyOf: (node: Node) => string,
  join: (old: Node, now: Node) => void = pair,
): void {
  const waiting = new Map<string, Node[]>();
  for (const node of old) {
    if (!isFree(node)) continue;
    const alike = waiting.get(keyOf(node));
    if (alike) alike.push(node);
    else waiting.set(keyOf(node), [node]);
  }

  for (const node of now) {
    if (!isFree(node)) continue;
    const alike = waiting.get(keyOf(node));
    while (alike?.[0] && !isFree(alike[0])) alike.shift();
    const other = alike?.shift();
    if (other) join(other, node);
  }
}

// Pairs the elements around the edit, which start before it and end after it.
function pairAround(old: Tree, now: Tree, prefix: number, suffix: number): void {
  const shift = now.source.length - old.source.length;
  const starting = new Map(now.all.map((node) => [node.start, node]));

  for (const node of old.all) {
    if (node.start >= prefix || node.end < old.source.length - suffix) continue;

    const other = starting.get(node.start);
    const isSame = other && other.name === node.name && other.end === node.end + shift;
    if (isSame && isFree(node) && isFree(other)) pair(node, other);
  }
}

// Pairs the children two paired elements still have free: the same opening tag
// first, then the same name, then one left alone on each side, whose name the
// edit changed.
function pairChildren(old: Node[], now: Node[]): void {
  pairAlike(old, now, (node) => node.opening);
  pairAlike(old, now, (node) => node.name);

  const [one, ...others] = old.filter(isFree);
  const [other, ...rest] = now.filter(isFree);
  if (one && other && others.length + rest.length === 0) pair(one, other);
}

function pairDown(old: Node[], now: Node[]): void {
  pairChildren(old, now);
  for (const node of now) if (node.match) pairDown(node.match.children, node.children);
}

// Pairs an element that went elsewhere and changed inside, by an opening tag
// that only it has.
function pairByOpening(old: Tree, now: Tree): void {
  const only = (nodes: Node[]) => {
    const counted = new Map<string, Node | undefined>();
    for (const node of nodes) {
      if (!isFree(node) || node.opening === `<${node.name}`) continue;
      counted.set(node.opening, counted.has(node.opening) ? undefined : node);
    }

    return counted;
  };
  const before = only(old.all);

  for (const [opening, node] of only(now.all)) {
    const other = before.get(opening);
    if (!node || !other || !isFree(node) || !isFree(other)) continue;

    pair(other, node);
    pairDown(other.children, node.children);
  }
}

// For each element of the new text, the index of the same element in the old
// one, or undefined for a new element.
export function matched(
  before: Reading,
  after: Reading,
  traces: Trace[] = [],
): (number | undefined)[] {
  const old = treeOf(before);
  const now = treeOf(after);

  const traced = traces.map((trace) => ({
    from: old.all.find((node) => node.start === trace.from),
    to: now.all.find((node) => node.start === trace.to),
  }));
  for (const { from, to } of traced) {
    if (from && to) pairWhole(from, to);
    else if (from) from.settled = true;
    else if (to) to.settled = true;
  }

  const moved = traced.flatMap(({ from }) => from ?? []);
  const made = traced.flatMap(({ to }) => to ?? []);
  const { prefix, suffix } = untouched(old, now, moved, made);
  pairUntouched(old, now, prefix, suffix);

  if (now.all.some(isFree)) {
    pairAlike(old.all, now.all, (node) => node.whole(), pairWhole);
    pairAround(old, now, prefix, suffix);
    pairDown(old.top, now.top);
    pairByOpening(old, now);
  }

  return now.all.map((node) => node.match?.index);
}

// A short name for a text, the same in every process. Not for secrets.
export function digest(text: string): string {
  let high = 0xdeadbeef;
  let low = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    high = Math.imul(high ^ code, 2_654_435_761);
    low = Math.imul(low ^ code, 1_597_334_677);
  }
  high =
    Math.imul(high ^ (high >>> 16), 2_246_822_507) ^ Math.imul(low ^ (low >>> 13), 3_266_489_909);
  low =
    Math.imul(low ^ (low >>> 16), 2_246_822_507) ^ Math.imul(high ^ (high >>> 13), 3_266_489_909);

  return (4_294_967_296 * (2_097_151 & low) + (high >>> 0)).toString(36);
}

const KEY_LENGTH = 6;

// The key of each element of the new text. An element the old text has keeps
// its key. A new one gets a key made from the text it first appears in and its
// place there, so two processes that see the same edit agree.
export function keysAfter(
  before: (Reading & { keys: string[] }) | undefined,
  after: Reading,
  traces?: Trace[],
): string[] {
  const kept = before ? matched(before, after, traces) : [];
  const taken = new Set(before?.keys);
  const text = digest(after.source);

  return after.elements.map((_, index) => {
    const old = kept[index];
    if (old !== undefined) return before!.keys[old]!;

    let key = digest(`${text} ${index}`).slice(-KEY_LENGTH);
    while (taken.has(key)) key = digest(key + text).slice(-KEY_LENGTH);
    taken.add(key);

    return key;
  });
}
