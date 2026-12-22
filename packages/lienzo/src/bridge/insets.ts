import type { Insets } from "./protocol.ts";

const AXES = [
  { near: "left", far: "right", size: "width" },
  { near: "top", far: "bottom", size: "height" },
] as const;

// The sides that place an absolutely positioned node, in px. `getComputedStyle`
// answers px even for `auto`, so what the page wrote is read from the style map.
export function insetsOf(node: Element): Insets {
  const style = getComputedStyle(node);
  if (style.position !== "absolute") return {};

  const written = node.computedStyleMap?.();
  const isAuto = (property: string) => written?.get(property)?.toString() === "auto";

  return Object.fromEntries(
    AXES.flatMap(({ near, far, size }) => {
      const held = written !== undefined && !isAuto(far);
      // Held on both sides, the node would stretch instead of moving.
      if (held && !isAuto(near) && isAuto(size)) return [];

      const side = held && isAuto(near) ? far : near;
      const value = Number.parseFloat(style.getPropertyValue(side));
      return Number.isNaN(value) ? [] : [[side, value]];
    }),
  );
}
