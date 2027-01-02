import type { Methods } from "../../../../src/bridge/protocol.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { revision } from "./edits.ts";
import { pageChanges } from "../frames/layers.ts";
import { selection, type Target } from "../frames/selection.ts";

export type Size = "width" | "height";
type Sizings = Methods["sizing"]["result"];

// How each selected element gets its size, by address.
async function sizingsOf(targets: Target[]) {
  const found = await Promise.all(
    targets.map(async (target): Promise<[string, Sizings]> => {
      const sizings = await ask(target.frame, "sizing", { ref: target }).catch(() => null);
      return [target.at, sizings];
    }),
  );

  return new Map(found);
}

const answer = createAnswer(() => {
  pageChanges();
  revision();

  return sizingsOf(selection());
});

export const sizingOf = (at: string, size: Size) => answer()?.get(at)?.[size];

// What a width or a height typed or dragged needs beside it to hold: an element
// that fills its parent takes no size of its own.
export function besideSize(at: string, styles: Record<string, string>): Record<string, string> {
  const sizes = (["width", "height"] as const).filter((size) => styles[size]);
  const flex = sizes.map((size) => sizingOf(at, size)?.ways.fixed.flex).find(Boolean);

  return flex === undefined ? {} : { flex };
}
