import { createSignal } from "solid-js";
import type { Landing } from "../../../src/bridge/protocol.ts";
import type { PlacesData } from "../../../src/protocol.ts";
import { familyOf } from "../../../src/source/family.ts";
import { parseLocation } from "../../../src/source/location.ts";
import { read } from "../api.ts";
import { ask } from "./bridge.ts";
import { apply } from "./edits.ts";
import { filesOn } from "./layers.ts";
import { setNotice } from "./notice.ts";
import { frameUnder, pointIn, type Pointer } from "./point.ts";
import { setSelected, type Target } from "./selection.ts";

// A new element or component to put on a page. `from` is the file that exports
// the component.
export type Item = { tag: string; text?: string; from?: string };

// What a drag carries to another place on a page: an element of the page, or a
// new one.
export type Cargo = { target: Target } | { item: Item };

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

async function openingsFor({ from }: Item, frame: string): Promise<PlacesData> {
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
  const isNew = "item" in cargo;
  const places = await (isNew ? openingsFor(cargo.item, frame) : placesFor(cargo.target.at));
  if (!places) return false;

  await ask(frame, "carry", { ref: isNew ? null : cargo.target, places });
  carriedIn = frame;

  return true;
}

// The page answers one question at a time, and only the last place counts.
async function findLanding() {
  for (let now = moving(); latest && now; now = moving()) {
    const { cargo } = now;
    const pointer = latest;
    latest = undefined;

    const frame = "item" in cargo ? frameUnder(pointer) : cargo.target.frame;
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

  // An edit selects the new element in the frame of the selected one.
  setSelected({ frame, at: landing.to, index: 0 });
  await insert(cargo.item, landing.to, landing.place);
}

// Puts a new element after the one at the location, or in it where the code
// takes nothing beside it, as with the root of a component.
export async function insertBy(item: Item, at: string) {
  const { beside, inside } = await openingsIn(parseLocation(at).file);

  await insert(item, at, !beside.includes(at) && inside.includes(at) ? "inside" : "after");
}

export function cancelMoving() {
  latest = undefined;
  setMoving(undefined);
}
