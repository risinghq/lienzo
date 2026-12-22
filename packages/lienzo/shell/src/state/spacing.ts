import { createResource } from "solid-js";
import { SIDES, type Sides, type Sizes } from "../canvas/spacing.ts";
import { ask } from "./bridge.ts";
import { pageChanges } from "./layers.ts";
import { isSame, selected, type Target } from "./selection.ts";

const PROPERTIES = (["margin", "border", "padding"] as const).flatMap((kind) =>
  SIDES.map((side) => (kind === "border" ? `border-${side}-width` : `${kind}-${side}`)),
);

function sidesOf(computed: Record<string, string>, name: (side: string) => string): Sides {
  const read = (side: string) => Number.parseFloat(computed[name(side)] ?? "0") || 0;

  return { top: read("top"), right: read("right"), bottom: read("bottom"), left: read("left") };
}

const [answer, { refetch }] = createResource(
  () => {
    const target = selected();
    return target ? { target, page: pageChanges() } : undefined;
  },
  async ({ target }): Promise<{ target: Target; sizes: Sizes } | undefined> => {
    const computed = await ask(target.frame, "computed", {
      ref: target,
      properties: PROPERTIES,
    }).catch(() => null);
    if (!computed) return undefined;

    const sizes = {
      margin: sidesOf(computed, (side) => `margin-${side}`),
      border: sidesOf(computed, (side) => `border-${side}-width`),
      padding: sidesOf(computed, (side) => `padding-${side}`),
    };
    return { target, sizes };
  },
);

export async function readSpacing() {
  await refetch();
}

// The last answer can be about the element selected before this one.
export function spacing(): Sizes | undefined {
  const last = answer.latest;

  return last && isSame(last.target, selected()) ? last.sizes : undefined;
}
