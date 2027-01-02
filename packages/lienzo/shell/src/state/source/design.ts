import { createSignal, refresh } from "solid-js";
import type { DesignData, PartUse, Result } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { revision } from "./edits.ts";
import { framesToSearch } from "../frames/layers.ts";
import { listed } from "../lib/listed.ts";
import { reveal } from "../frames/reveal.ts";
import { select, type Target } from "../frames/selection.ts";

// Whether the sheet with the project's design system is open.
export const [isDesigning, setIsDesigning] = createSignal(false);

// The `key` of the token or component whose uses the sheet lists.
export const [chosenPart, setChosenPart] = createSignal<string>();

type Read = { data?: DesignData; problem?: string };

async function readDesign(): Promise<Read> {
  const result = await read("design.list", {}).catch((): Result => {
    return { ok: false, reason: "The dev server did not answer." };
  });

  return result.ok ? { data: result.data as DesignData } : { problem: result.reason };
}

// The last list, which a sheet that opens again shows until the next is there.
let last: Promise<Read> | undefined;

const design = createAnswer(() => {
  if (!isDesigning()) return last;
  revision();

  return (last = readDesign());
});

export const designData = () => design()?.data;
export const designProblem = () => design()?.problem;
export const refreshDesign = () => void refresh(design);

const uses = createAnswer(() => {
  const key = isDesigning() ? chosenPart() : undefined;
  if (key === undefined) return undefined;
  revision();

  return listed<PartUse>(read("design.uses", { key })).then((list) => ({ key, ...list }));
});

// Where the chosen part is used, once that is known.
export function chosenUses() {
  const known = uses();

  return known?.key === chosenPart() ? known : undefined;
}

export const refreshUses = () => void refresh(uses);

// The first place an open page draws an element, or undefined when none does.
export async function drawnPlace(at: string): Promise<Target | undefined> {
  const counts = await Promise.all(
    framesToSearch().map(async ({ id }) => ({
      id,
      count: await ask(id, "count", { at }).catch(() => 0),
    })),
  );
  const drawing = counts.find(({ count }) => count > 0);

  return drawing && { frame: drawing.id, at, index: 0 };
}

export function showOnCanvas(target: Target) {
  select(target, false);
  void reveal(target.frame, target);
}
