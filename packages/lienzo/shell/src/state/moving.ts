import { createSignal } from "solid-js";
import type { Landing } from "../../../src/bridge/protocol.ts";
import type { PlacesData } from "../../../src/protocol.ts";
import { familyOf } from "../../../src/source/family.ts";
import { parseLocation } from "../../../src/source/location.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { apply } from "./edits.ts";
import { filesOn, setLayers } from "./layers.ts";
import { setNotice } from "./notice.ts";
import { frameUnder, pointIn, type Pointer } from "./point.ts";
import { setGap, setSelected, type Target } from "./selection.ts";

// A new element or component to put on a page. `from` is the file that exports
// the component.
export type Item = { tag: string; text?: string; from?: string };

// What a drag carries to another place on a page: an element of the page, a new
// one, or a wish for an agent to write something there.
export type Cargo = { target: Target } | { item: Item } | { wish: true };

// `landing` is where the cargo would go now in `frame`, and is missing where
// the code cannot take it.
export type Moving = { cargo: Cargo; frame?: string; landing?: Landing };

const [moving, setMoving] = createSignal<Moving>();
export { moving };

let latest: Pointer | undefined;
let asking: Promise<void> | undefined;

// The frame whose page knows the places for the cargo of this drag.
let carriedIn: string | undefined;

// Where the code lets the element go. An element that cannot move says why.
export async function placesFor(at: string): Promise<PlacesData | undefined> {
  const result = await read("element.places", { at });
  if (result.ok) return result.data as PlacesData;

  setNotice(result.reason);
  return undefined;
}

const NONE: PlacesData = { beside: [], inside: [] };

// Where a file takes a new element. A file that cannot be read takes none.
async function openingsIn(file: string): Promise<PlacesData> {
  const result = await read("element.openings", { file });

  return result.ok ? (result.data as PlacesData) : NONE;
}

async function openingsFor(from: string | undefined, frame: string): Promise<PlacesData> {
  // Only the frame the Layers tab shows has its layers kept up to date.
  setLayers(frame, await ask(frame, "layers", {}));

  const files = filesOn(frame).filter(
    (file) => from === undefined || familyOf(file) === familyOf(from),
  );
  const found = await Promise.all(files.map(openingsIn));

  return {
    beside: found.flatMap(({ beside }) => beside),
    inside: found.flatMap(({ inside }) => inside),
  };
}

async function carry(cargo: Cargo, frame: string): Promise<boolean> {
  const target = "target" in cargo ? cargo.target : null;
  const from = "item" in cargo ? cargo.item.from : undefined;
  const places = await (target ? placesFor(target.at) : openingsFor(from, frame));
  if (!places) return false;

  await ask(frame, "carry", { ref: target, places });
  carriedIn = frame;

  return true;
}

// The page answers one question at a time, and only the last place counts.
async function findLanding() {
  for (let now = moving(); latest && now; now = moving()) {
    const { cargo } = now;
    const pointer = latest;
    latest = undefined;

    const frame = "target" in cargo ? cargo.target.frame : frameUnder(pointer);
    if (frame === undefined) {
      setMoving({ cargo });
      continue;
    }
    if (carriedIn !== frame && !(await carry(cargo, frame))) return cancelMoving();

    const point = pointIn(frame, pointer);
    const landing = point && (await ask(frame, "landing", point));
    if (moving()?.cargo === cargo) setMoving({ cargo, frame, landing: landing ?? undefined });
  }
}

export function startMoving(cargo: Cargo) {
  carriedIn = undefined;
  setMoving({ cargo });
}

export function moveOver(pointer: Pointer) {
  latest = pointer;
  asking ??= findLanding()
    .catch(cancelMoving)
    .finally(() => (asking = undefined));
}

export function moveTo(at: string, { to, place }: Pick<Landing, "to" | "place">) {
  return apply("element.move", { at, to, place });
}

function insert({ tag, text, from }: Item, at: string, place: Landing["place"]) {
  return apply("element.insert", {
    at,
    tag,
    place,
    ...(from !== undefined && { from }),
    ...(text !== undefined && { text }),
  });
}

export async function letGoThere() {
  await asking;
  const now = moving();
  setMoving(undefined);
  if (!now?.landing || now.frame === undefined) return;

  const { cargo, frame, landing } = now;
  if ("target" in cargo) {
    await moveTo(cargo.target.at, landing);
    return;
  }

  const target = { frame, at: landing.to, index: 0 };
  setSelected(target);
  if ("wish" in cargo) {
    setGap({ target, place: landing.place });
    return;
  }

  // An edit selects the new element in the frame of the selected one.
  await insert(cargo.item, landing.to, landing.place);
}

// Puts a new element, or a wish for one, after the target, or in it where the
// code takes nothing beside it, as with the root of a component.
export async function putBy(cargo: { item: Item } | { wish: true }, target: Target) {
  const { at } = target;
  const { beside, inside } = await openingsIn(parseLocation(at).file);
  const place = !beside.includes(at) && inside.includes(at) ? "inside" : "after";

  if ("wish" in cargo) setGap({ target, place });
  else await insert(cargo.item, at, place);
}

export function cancelMoving() {
  latest = undefined;
  setMoving(undefined);
}
