import { refresh } from "solid-js";
import { SIDES, type Sides, type Sizes } from "../../lib/spacing.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { pageChanges } from "../frames/layers.ts";
import { isSame, selected, type Target } from "../frames/selection.ts";

const PROPERTIES = [
  ...(["margin", "border", "padding"] as const).flatMap((kind) =>
    SIDES.map((side) => (kind === "border" ? `border-${side}-width` : `${kind}-${side}`)),
  ),
  "row-gap",
  "column-gap",
  "width",
  "height",
];

// The browser answers `auto` for a box that takes no width or height.
function lengthOf(computed: Record<string, string>, property: string): number | undefined {
  const length = Number.parseFloat(computed[property] ?? "");

  return Number.isNaN(length) ? undefined : length;
}

const read = (computed: Record<string, string>, property: string) =>
  Number.parseFloat(computed[property] ?? "0") || 0;

function sidesOf(computed: Record<string, string>, name: (side: string) => string): Sides {
  const side = (one: string) => read(computed, name(one));

  return { top: side("top"), right: side("right"), bottom: side("bottom"), left: side("left") };
}

type Spaced = { target: Target; sizes: Sizes };

async function spacedOf(target: Target): Promise<Spaced | undefined> {
  const [computed, insets] = await Promise.all([
    ask(target.frame, "computed", { ref: target, properties: PROPERTIES }).catch(() => null),
    ask(target.frame, "insets", { ref: target }).catch(() => ({})),
  ]);
  if (!computed) return undefined;

  const sizes = {
    margin: sidesOf(computed, (side) => `margin-${side}`),
    border: sidesOf(computed, (side) => `border-${side}-width`),
    padding: sidesOf(computed, (side) => `padding-${side}`),
    gap: { row: read(computed, "row-gap"), column: read(computed, "column-gap") },
    size: { width: lengthOf(computed, "width"), height: lengthOf(computed, "height") },
    insets,
  };

  return { target, sizes };
}

const answer = createAnswer(() => {
  pageChanges();
  const target = selected();

  return target && spacedOf(target);
});

export async function readSpacing() {
  await refresh(answer);
}

// The last answer can be about the element selected before this one.
export function spacing(): Sizes | undefined {
  const last = answer();

  return last && isSame(last.target, selected()) ? last.sizes : undefined;
}
