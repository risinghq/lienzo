import { createResource } from "solid-js";
import { SIDES, type Sides } from "../canvas/spacing.ts";
import { ask } from "./bridge.ts";
import { pageChanges } from "./layers.ts";
import { selected } from "./selection.ts";

export type Spacing = { margin: Sides; border: Sides; padding: Sides };

const PROPERTIES = (["margin", "border", "padding"] as const).flatMap((kind) =>
  SIDES.map((side) => (kind === "border" ? `border-${side}-width` : `${kind}-${side}`)),
);

function sidesOf(computed: Record<string, string>, name: (side: string) => string): Sides {
  const read = (side: string) => Number.parseFloat(computed[name(side)] ?? "0") || 0;

  return { top: read("top"), right: read("right"), bottom: read("bottom"), left: read("left") };
}

export const [spacing] = createResource(
  () => {
    const target = selected();
    return target ? { target, page: pageChanges() } : undefined;
  },
  async ({ target }): Promise<Spacing | undefined> => {
    const computed = await ask(target.frame, "computed", {
      ref: target,
      properties: PROPERTIES,
    }).catch(() => null);
    if (!computed) return undefined;

    return {
      margin: sidesOf(computed, (side) => `margin-${side}`),
      border: sidesOf(computed, (side) => `border-${side}-width`),
      padding: sidesOf(computed, (side) => `padding-${side}`),
    };
  },
);
