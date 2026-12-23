import { createEffect, createRoot, on } from "solid-js";
import { places } from "../api.ts";
import { answered, bumpRevision, isEditing, revision } from "./edits.ts";
import { followMoved, selection, setIsGone } from "./selection.ts";

// The text each selected element was last found in, by its location. It says
// nothing once an edit of this canvas is answered after it.
let seen = new Map<string, string>();
let seenAfter = 0;
let latest = 0;

const seenOf = (at: string) => (seenAfter === answered() ? seen.get(at) : undefined);

// Finds the selected elements in their files as they are now, and moves the
// selection to where an edit made outside this canvas left them. An edit of
// this canvas says itself where they went, so nothing moves while one is sent.
async function find(moves: boolean) {
  const turn = ++latest;
  const after = answered();
  const asked = [...new Set(selection().map(({ at }) => at))].filter((at) => at !== "");
  if (asked.length === 0) return;

  const found = await places(asked.map((at) => ({ at, ...(moves && { seen: seenOf(at) }) })));
  if (!found || turn !== latest || after !== answered() || isEditing()) return;

  seen = new Map(found.flatMap(({ to, seen }) => (to && seen ? [[to, seen]] : [])));
  seenAfter = after;
  if (found.every(({ from, to }) => from === to)) return;

  followMoved({ moved: found });
  if (selection().length === 0) setIsGone(true);
}

// The panels read the selected element once it is found again: its old place
// can hold another one.
export async function filesChanged() {
  if (!isEditing()) await find(true).catch(() => {});
  bumpRevision();
}

const isKnown = () => selection().every(({ at }) => at === "" || seenOf(at) !== undefined);

export function followFiles() {
  createRoot(() => {
    createEffect(
      on([selection, revision], () => {
        if (!isKnown()) void find(false).catch(() => {});
      }),
    );
  });
}
