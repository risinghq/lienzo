import { ATTRIBUTE } from "../protocol.ts";
import { elementAt } from "./hit.ts";
import type { Rect } from "./protocol.ts";

const STAMPED = `[${ATTRIBUTE}]`;

// How much of an element an area has to take in to cover it.
const COVERED_PART = 0.5;

// An agent reads each one, so an area over a long list names only its start.
const MOST_COVERED = 12;

// A box drawn along an element's edge can stand a pixel out of it.
const SLACK = 1;

function holds(node: Element, { x, y, width, height }: Rect): boolean {
  const box = node.getBoundingClientRect();

  return (
    box.left <= x + SLACK &&
    box.top <= y + SLACK &&
    box.right >= x + width - SLACK &&
    box.bottom >= y + height - SLACK
  );
}

// The innermost stamped element around the whole area, of those under its
// middle, or else the outermost of them.
export function holderOf(area: Rect): Element | null {
  const middle = elementAt({ x: area.x + area.width / 2, y: area.y + area.height / 2 });

  let holder = middle?.closest(STAMPED) ?? document.body.querySelector(STAMPED);
  while (holder && !holds(holder, area)) {
    const outer = holder.parentElement?.closest(STAMPED);
    if (!outer) break;
    holder = outer;
  }

  return holder;
}

const isDrawn = (node: Element) => node.getClientRects().length > 0;

// The nearest stamped element around the node that has a box. One with
// `display: contents` has none, and stands for what it holds.
function outerOf(node: Element): Element | null {
  let outer = node.parentElement?.closest(STAMPED) ?? null;
  while (outer && !isDrawn(outer)) outer = outer.parentElement?.closest(STAMPED) ?? null;

  return outer;
}

function touches(node: Element, { x, y, width, height }: Rect): boolean {
  const box = node.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return false;

  return box.left < x + width && box.right > x && box.top < y + height && box.bottom > y;
}

// The elements an area picks: those it touches of the ones directly in its
// holder, so a pull across two cards picks the cards and not their words. An
// area with nothing in it but its holder picks that.
export function touchedBy(area: Rect): Element[] {
  const holder = holderOf(area);
  if (!holder) return [];

  const touched = [...holder.querySelectorAll(STAMPED)].filter(
    (node) => touches(node, area) && outerOf(node) === holder,
  );

  return touched.length > 0 || !touches(holder, area) ? touched : [holder];
}

function partIn(node: Element, area: Rect): number {
  const box = node.getBoundingClientRect();
  const width = Math.min(box.right, area.x + area.width) - Math.max(box.left, area.x);
  const height = Math.min(box.bottom, area.y + area.height) - Math.max(box.top, area.y);
  if (width <= 0 || height <= 0) return 0;

  return (width * height) / (box.width * box.height);
}

// The stamped elements in the holder that the area covers, without those in
// another one it covers.
export function coveredBy(area: Rect, holder: Element): Element[] {
  const covered: Element[] = [];
  for (const node of holder.querySelectorAll(STAMPED)) {
    if (covered.length === MOST_COVERED) break;
    // Document order puts the last one covered before what is in it.
    if (covered.at(-1)?.contains(node)) continue;
    if (partIn(node, area) >= COVERED_PART) covered.push(node);
  }

  return covered;
}
