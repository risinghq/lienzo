import { createSignal } from "solid-js";
import type { Placed } from "../../../src/protocol.ts";

export type Target = { frame: string; at: string; index: number };

export const [selected, setSelected] = createSignal<Target | undefined>(undefined, {
  equals: isSame,
});
export const [hovered, setHovered] = createSignal<Target | undefined>(undefined, {
  equals: isSame,
});

export function isSame(one: Target | undefined, other: Target | undefined): boolean {
  return one?.frame === other?.frame && one?.at === other?.at && one?.index === other?.index;
}

let anchor: Omit<Target, "at"> | undefined;

export function isPlaced(data: unknown): data is Placed {
  return typeof data === "object" && data !== null && "at" in data;
}

export function follow({ at }: Placed) {
  const current = selected();
  if (current) anchor = { frame: current.frame, index: current.index };

  setSelected(at === null || !anchor ? undefined : { ...anchor, at });
}
