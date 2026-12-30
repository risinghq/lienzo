import type { Sizing, SizingOf } from "./protocol.ts";
import { isOutOfFlow } from "./span.ts";

type Size = "width" | "height";

// How the parent decides the size of a node that states none: along a flex
// container, across it, in a cell of a grid, in the flow of a block, or not at
// all.
type Flow = "main" | "cross" | "cell" | "block" | "free";

function flowOf(node: Element, size: Size): Flow {
  if (isOutOfFlow(node)) return "free";

  const { display, flexDirection } = getComputedStyle(node.parentElement ?? node);
  if (display.endsWith("grid")) return "cell";
  if (!display.endsWith("flex")) return "block";

  return flexDirection.startsWith("row") === (size === "width") ? "main" : "cross";
}

const SELF = {
  cross: { width: "align-self", height: "align-self" },
  cell: { width: "justify-self", height: "align-self" },
};

const STRETCHES = ["normal", "stretch", "legacy"];

// Whether the parent stretches a node that states no size.
function isStretched(node: Element, self: string): boolean {
  const own = getComputedStyle(node).getPropertyValue(self);
  const items = self.replace("self", "items");
  const given =
    own === "auto" && node.parentElement
      ? getComputedStyle(node.parentElement).getPropertyValue(items)
      : own;

  return STRETCHES.includes(given);
}

// These take the size of what they hold, even in the flow of a block.
const REPLACED = ["img", "video", "canvas", "iframe", "input", "select", "textarea", "button"];

const isShrunk = (node: Element) =>
  REPLACED.includes(node.localName) ||
  !/^(block|flex|grid|flow-root|list-item)$/.test(getComputedStyle(node).display);

const HUGS = ["fit-content", "max-content", "min-content"];

function sizingOf(node: Element, size: Size): SizingOf {
  const style = getComputedStyle(node);
  // `getComputedStyle` answers px even for `auto`.
  const written = node.computedStyleMap?.().get(size)?.toString();
  const flow = flowOf(node, size);
  const self = flow === "cross" || flow === "cell" ? SELF[flow][size] : undefined;
  const stretched = self !== undefined && isStretched(node, self);

  const isMain = flow === "main";
  const grows = isMain && Number(style.flexGrow) > 0;
  const hasBasis = isMain && style.flexBasis !== "auto";

  function unstated(): Sizing {
    if (flow === "block") return size === "width" && !isShrunk(node) ? "fill" : "hug";

    return stretched ? "fill" : "hug";
  }

  function now(): Sizing | null {
    if (grows) return "fill";

    const stated = hasBasis ? style.flexBasis : written;
    if (stated === undefined) return null;
    if (stated === "auto") return unstated();
    if (stated === "100%") return "fill";
    if (HUGS.includes(stated)) return "hug";

    return /^[\d.]+px$/.test(stated) ? "fixed" : null;
  }

  // Without a size of its own, as `auto` is what most nodes have already.
  const free: Record<string, string> = written === "auto" ? {} : { [size]: "auto" };
  // What makes the size the node states the one it gets.
  const still: Record<string, string> = grows || hasBasis ? { flex: "0 1 auto" } : {};

  function fill(): Record<string, string> {
    if (isMain) return { ...free, flex: "1" };
    if (self !== undefined) return { ...free, ...(!stretched && { [self]: "stretch" }) };

    return flow === "block" && size === "width" && !isShrunk(node) ? free : { [size]: "100%" };
  }

  return {
    now: now(),
    ways: {
      fixed: { ...still, [size]: `${Math.round(Number.parseFloat(style[size]))}px` },
      hug: { ...still, ...(unstated() === "hug" ? free : { [size]: "fit-content" }) },
      fill: fill(),
    },
  };
}

// How the node gets its width and its height, and what to write for it to get
// them another way. None for one in a line of text, which takes no size.
export function sizingsOf(node: Element): Record<Size, SizingOf> | null {
  if (getComputedStyle(node).display === "inline" || node.getClientRects().length === 0) {
    return null;
  }

  return { width: sizingOf(node, "width"), height: sizingOf(node, "height") };
}
