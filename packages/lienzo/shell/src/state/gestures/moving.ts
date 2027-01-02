import { createSignal, flush } from "solid-js";
import type { Landing } from "../../../../src/bridge/protocol.ts";
import type { PlacesData } from "../../../../src/protocol.ts";
import { familyOf } from "../../../../src/source/family.ts";
import { fileOf } from "../../../../src/source/location.ts";
import { read } from "../../api.ts";
import { lastOnly } from "../../lib/lastOnly.ts";
import { ask } from "../frames/bridge.ts";
import { apply, naming } from "../source/edits.ts";
import { beginGesture, endGesture, type Gesture } from "./gesture.ts";
import { filesOn, setLayers } from "../frames/layers.ts";
import type { Picture } from "../source/images.ts";
import { setNotice } from "../link/notice.ts";
import { frameUnder, pointIn, type Pointer } from "../frames/point.ts";
import { addressesOf, setMark, setSelected, type Target } from "../frames/selection.ts";

// Where a component is imported from: a file of the project or a module of a
// package. `family` is the kind of file that can draw it.
type Source = { from: string; family: string };

// A new element to put on a page, or a component when it has a `source`. An
// image tells its `picture` once it is put down, as a new one is sent only then.
export type Item = {
  tag: string;
  text?: string;
  source?: Source;
  picture?: () => Promise<Picture | undefined>;
};

export const imageItem = (picture: Item["picture"]): Item => ({ tag: "img", picture });

// Something new: an element, or a wish for an agent to write something there.
export type New = { item: Item } | { wish: true };

// What a drag carries to another place on a page: elements of the page, all in
// one frame, or something new.
export type Cargo = { targets: Target[] } | New;

// `landing` is where the cargo would go now in `frame`, and is missing where
// the code cannot take it. `copies` when the elements stay and copies go there.
export type Moving = { cargo: Cargo; copies: boolean; frame?: string; landing?: Landing };

const [moving, setMoving] = createSignal<Moving>();
export { moving };

type Drag = Gesture & {
  places: ReturnType<typeof lastOnly<Pointer>>;
  pointer?: Pointer;
  // The frame whose page knows the places for the cargo.
  carriedIn?: string;
  // A key that comes up after the drop says nothing about it.
  isLetGo: boolean;
};

// The drag that `moving` shows. What waited for an answer goes on only while
// its own drag is still this one.
let current: Drag | undefined;

// Where the code lets the elements go. Elements that cannot move say why.
export async function placesFor(elements: string[]): Promise<PlacesData | undefined> {
  const result = await read("element.places", naming(elements));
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

async function openingsFor(family: string | undefined, frame: string): Promise<PlacesData> {
  // Only the frame the Layers tab shows has its layers kept up to date.
  setLayers(frame, await ask(frame, "layers", {}));
  flush();

  const files = filesOn(frame).filter((file) => family === undefined || familyOf(file) === family);
  const found = await Promise.all(files.map(openingsIn));

  return {
    beside: found.flatMap(({ beside }) => beside),
    inside: found.flatMap(({ inside }) => inside),
  };
}

async function carry(drag: Drag, cargo: Cargo, frame: string): Promise<void> {
  const at = "targets" in cargo ? addressesOf(cargo.targets) : [];
  const family = "item" in cargo ? cargo.item.source?.family : undefined;
  const places = await (at.length > 0 ? placesFor(at) : openingsFor(family, frame));
  if (!places) return end(drag);
  if (drag !== current) return;

  await ask(frame, "carry", { at, places });
  drag.carriedIn = frame;
}

async function findLanding(drag: Drag, pointer: Pointer, frameAt: typeof frameUnder) {
  if (drag !== current) return;

  const { cargo, copies } = moving()!;
  const frame = "targets" in cargo ? cargo.targets[0]?.frame : frameAt(pointer);
  if (frame === undefined) return void setMoving({ cargo, copies });

  if (drag.carriedIn !== frame) await carry(drag, cargo, frame);
  if (drag !== current) return;

  const point = pointIn(frame, pointer);
  const landing = point && (await ask(frame, "landing", { ...point, copies }));
  if (drag !== current) return;

  setMoving((now) => now && { ...now, frame, landing: landing ?? undefined });
  flush();
}

// Asks about the drag as it was just set.
function look(drag: Drag, pointer: Pointer) {
  flush();
  drag.pointer = pointer;
  drag.places.ask(pointer);
}

// `frameAt` finds the frame under the pointer, for a drag whose own layer
// covers the frames.
export function startMoving(cargo: Cargo, frameAt = frameUnder) {
  const drag: Drag = {
    cancel: () => end(drag),
    places: lastOnly((pointer) => findLanding(drag, pointer, frameAt).catch(() => end(drag))),
    isLetGo: false,
  };
  beginGesture(drag);
  current = drag;
  setMoving({ cargo, copies: false });
}

export function moveOver(pointer: Pointer, copies: boolean) {
  if (!current || current.isLetGo) return;

  setMoving((now) => now && { ...now, copies });
  look(current, pointer);
}

// Alt can go down or up while the pointer stays still.
export function setCopies(copies: boolean) {
  const now = moving();
  if (!now || !current || current.isLetGo || now.copies === copies) return;

  setMoving({ ...now, copies });
  if (current.pointer) look(current, current.pointer);
}

// A page that loads again has to be told the places again.
export function forgetCarried(frame: string) {
  if (current?.carriedIn === frame) current.carriedIn = undefined;
}

// Puts the elements at the place, or copies of them.
export function putAt(
  elements: string[],
  { to, place }: Pick<Landing, "to" | "place">,
  copies: boolean,
) {
  const name = copies ? "element.duplicate" : "element.move";

  return apply(name, { ...naming(elements), to, place });
}

async function insert(item: Item, at: string, place: Landing["place"]) {
  const { tag, text, source, picture } = item;
  if (picture) {
    const shown = await picture();
    return shown && apply("image.insert", { at, place, ...shown });
  }

  return apply("element.insert", {
    at,
    tag,
    place,
    ...(source && { from: source.from }),
    ...(text !== undefined && { text }),
  });
}

// `copying` as the keys were when the pointer came up. Returns whether the cargo
// had a place to go.
export async function letGoThere(copying: boolean): Promise<boolean> {
  const drag = current;
  if (!drag || drag.isLetGo) return false;

  setCopies(copying);
  drag.isLetGo = true;
  await drag.places.settled();
  if (drag !== current) return false;

  const now = moving();
  end(drag);
  if (!now?.landing || now.frame === undefined) return false;

  const { cargo, copies, frame, landing } = now;
  if ("targets" in cargo) {
    await putAt(addressesOf(cargo.targets), landing, copies);
    return true;
  }

  const target = { frame, at: landing.to, index: 0 };
  setSelected(target);
  if ("wish" in cargo) {
    setMark({ kind: "gap", target, place: landing.place });
    return true;
  }

  // An edit selects the new element in the frame of the selected one.
  await insert(cargo.item, landing.to, landing.place);
  return true;
}

// Puts a new element, or a wish for one, after the target, or in it where the
// code takes nothing beside it, as with the root of a component.
export async function putBy(cargo: New, target: Target) {
  const { at } = target;
  const { beside, inside } = await openingsIn(fileOf(at));
  const place = !beside.includes(at) && inside.includes(at) ? "inside" : "after";

  if ("wish" in cargo) setMark({ kind: "gap", target, place });
  else await insert(cargo.item, at, place);
}

function end(drag: Drag) {
  if (drag !== current) return;

  current = undefined;
  setMoving(undefined);
  endGesture(drag);
}

export function cancelMoving() {
  if (current) end(current);
}
