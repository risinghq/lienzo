import { createSignal } from "solid-js";
import type { PlacesData } from "../../../src/protocol.ts";
import { moveTo, placesFor } from "../state/moving.ts";
import type { RowData } from "./rows.ts";

export type Place = "before" | "after" | "inside";

const [dragged, setDragged] = createSignal<RowData>();
const [places, setPlaces] = createSignal<PlacesData>();
const [over, setOver] = createSignal<{ key: string; place: Place }>();
export { dragged };

export const placeOver = (key: string) => (over()?.key === key ? over()!.place : undefined);

export async function startDrag(row: RowData) {
  setDragged(row);
  const found = await placesFor(row.target.at);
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
function placeIn(at: string, { clientY, currentTarget }: DragEvent): Place | undefined {
  const beside = places()?.beside.includes(at);
  const inside = places()?.inside.includes(at);
  const { top, height } = (currentTarget as Element).getBoundingClientRect();
  const part = (clientY - top) / height;

  if (inside && (!beside || (part >= 0.3 && part <= 0.7))) return "inside";
  if (!beside) return undefined;

  return part < 0.5 ? "before" : "after";
}

export function dragOver({ key, target }: RowData, event: DragEvent) {
  const place = placeIn(target.at, event);
  if (!place) return;

  event.preventDefault();
  setOver({ key, place });
}

export function dropOn({ target }: RowData, event: DragEvent) {
  const from = dragged();
  const place = placeIn(target.at, event);
  if (!from || !place) return;

  event.preventDefault();
  void moveTo(from.target.at, { to: target.at, place });
}
