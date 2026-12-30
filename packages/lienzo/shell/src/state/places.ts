import { createEffect, createRoot } from "solid-js";
import { fileOf } from "../../../src/source/location.ts";
import { whereIs } from "../api.ts";
import { createAnswer } from "./answer.ts";
import { revision } from "./edits.ts";
import { selection, setIsGone, setSelection } from "./selection.ts";

// What people read for an element: its line, and only its file until that is
// known.
export function createPlace(at: () => string): () => string {
  const placed = async (asked: string) => ({ at: asked, place: await whereIs(asked) });
  const found = createAnswer(() => {
    revision();

    return placed(at());
  });

  return () => {
    const last = found();
    const place = last?.at === at() ? last.place : undefined;

    return place ?? fileOf(at());
  };
}

// Takes out of the selection the elements that a change of the files removed.
export function dropGone() {
  const check = async (asked: number) => {
    const addresses = [...new Set(selection().map(({ at }) => at))].filter((at) => at !== "");
    const places = await Promise.all(addresses.map(whereIs));
    if (asked !== revision()) return;

    const gone = addresses.filter((_, index) => places[index] === null);
    const left = selection().filter(({ at }) => !gone.includes(at));
    if (left.length === selection().length) return;

    setSelection(left);
    if (left.length === 0) setIsGone(true);
  };

  createRoot(() => createEffect(revision, (now) => void check(now), { defer: true }));
}
