import { createSignal } from "solid-js";
import type { Placed } from "../../../src/protocol.ts";

export type Target = { frame: string; at: string; index: number };

export const [selected, setSelected] = createSignal<Target>();
export const [hovered, setHovered] = createSignal<Target>();

let anchor: Omit<Target, "at"> | undefined;

export function isPlaced(data: unknown): data is Placed {
  return typeof data === "object" && data !== null && "at" in data;
}

export function follow({ at }: Placed) {
  const current = selected();
  if (current) anchor = { frame: current.frame, index: current.index };

  setSelected(at === null || !anchor ? undefined : { ...anchor, at });
}
