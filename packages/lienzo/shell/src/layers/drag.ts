import { createSignal } from "solid-js";
import type { PlacesData } from "../../../src/protocol.ts";
import { placesFor, putAt } from "../state/gestures/moving.ts";
import { addresses, isSame, selection } from "../state/frames/selection.ts";
import type { RowData } from "./rows.ts";

export type Place = "before" | "after" | "inside";

const [dragged, setDragged] = createSignal<RowData>();
// The elements the drag takes: the selection when the row is in it.
let carried: string[] = [];
const [places, setPlaces] = createSignal<PlacesData>();
const [over, setOver] = createSignal<{ key: string; place: Place }>();
export { dragged };

export const placeOver = (key: string) => (over()?.key === key ? over()!.place : undefined);

export async function startDrag(row: RowData) {
  const { target } = row;
  carried = selection().some((one) => isSame(one, target)) ? addresses() : [target.at];
  setDragged(row);
  const found = await placesFor(carried);
  if (dragged() === row) setPlaces(found);
}

export function leaveRow(key: string) {
  if (placeOver(key)) setOver(undefined);
}

export function endDrag() {
  setDragged(undefined);
  setPlaces(undefined);
  setOver(undefined);
}

// The top and the bottom of a row are beside its element, the middle is in it.
// Where the code takes only one of the two, the whole row means that one.
// A copy can go beside its own element too.
function placeIn(at: string, event: DragEvent): Place | undefined {
  const { altKey, clientY, currentTarget } = event;
  const beside = places()?.beside.includes(at) || (altKey && carried.includes(at) && places());
  const inside = places()?.inside.includes(at);
  const { top, height } = (currentTarget as Element).getBoundingClientRect();
  const part = (clientY - top) / height;

  if (inside && (!beside || (part >= 0.3 && part <= 0.7))) return "inside";
  if (!beside) return undefined;

  return part < 0.5 ? "before" : "after";
}

export function dragOver({ key, target }: RowData, event: DragEvent) {
  const place = placeIn(target.at, event);
  if (!place) {
    leaveRow(key);
    return;
  }

  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = event.altKey ? "copy" : "move";
  setOver({ key, place });
}

export function dropOn({ target }: RowData, event: DragEvent) {
  const place = placeIn(target.at, event);
  if (!dragged() || !place) return;

  event.preventDefault();
  void putAt(carried, { to: target.at, place }, event.altKey);
}
