import { createResource } from "solid-js";
import type { Methods } from "../../../src/bridge/protocol.ts";
import { ask } from "./bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "./layers.ts";
import { selection } from "./selection.ts";

export type Size = "width" | "height";
type Sizings = Methods["sizing"]["result"];

// How each selected element gets its size, by address.
const [answer] = createResource(
  () => ({ targets: selection(), page: pageChanges(), revision: revision() }),
  async ({ targets }) => {
    const found = await Promise.all(
      targets.map(async (target): Promise<[string, Sizings]> => {
        const sizings = await ask(target.frame, "sizing", { ref: target }).catch(() => null);
        return [target.at, sizings];
      }),
    );

    return new Map(found);
  },
);

export const sizingOf = (at: string, size: Size) => answer.latest?.get(at)?.[size];

// What a width or a height typed or dragged needs beside it to hold: an element
// that fills its parent takes no size of its own.
export function besideSize(at: string, styles: Record<string, string>): Record<string, string> {
  const sizes = (["width", "height"] as const).filter((size) => styles[size]);
  const flex = sizes.map((size) => sizingOf(at, size)?.ways.fixed.flex).find(Boolean);

  return flex === undefined ? {} : { flex };
}
