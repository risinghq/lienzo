import { createSignal } from "solid-js";
import type { Landing } from "../../../src/bridge/protocol.ts";
import type { PlacesData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { apply } from "./edits.ts";
import { setNotice } from "./notice.ts";
import { pointIn, type Pointer } from "./point.ts";
import type { Target } from "./selection.ts";

// An element dragged to another place on the page. `landing` is where it would
// go now, and is missing where the code cannot take it.
export type Moving = { target: Target; landing?: Landing };

const [moving, setMoving] = createSignal<Moving>();
export { moving };

let latest: Pointer | undefined;
let asking: Promise<void> | undefined;

// The element whose places the page knows, in this drag.
let carried: Target | undefined;

// Where the code lets the element go. An element that cannot move says why.
export async function placesFor(at: string): Promise<PlacesData | undefined> {
  const result = await read("element.places", { at });
  if (result.ok) return result.data as PlacesData;

  setNotice(result.reason);
  return undefined;
}

async function carry(target: Target): Promise<boolean> {
  const places = await placesFor(target.at);
  if (!places) return false;

  await ask(target.frame, "carry", { ref: target, places });
  carried = target;

  return true;
}

// The page answers one question at a time, and only the last place counts.
async function findLanding() {
  for (let now = moving(); latest && now; now = moving()) {
    const { target } = now;
    if (carried !== target && !(await carry(target))) return cancelMoving();

    const point = latest && pointIn(target.frame, latest);
    latest = undefined;
    if (!point) return;

    const landing = await ask(target.frame, "landing", point);
    if (moving()?.target === target) setMoving({ target, landing: landing ?? undefined });
  }
}

export function moveOver(target: Target, pointer: Pointer) {
  if (!moving()) {
    carried = undefined;
    setMoving({ target });
  }
  latest = pointer;
  asking ??= findLanding()
    .catch(cancelMoving)
    .finally(() => (asking = undefined));
}

export function moveTo(at: string, { to, place }: Pick<Landing, "to" | "place">) {
  return apply("element.move", { at, to, place });
}

export async function letGoThere() {
  await asking;
  const now = moving();
  setMoving(undefined);

  if (now?.landing) await moveTo(now.target.at, now.landing);
}

export function cancelMoving() {
  latest = undefined;
  setMoving(undefined);
}
