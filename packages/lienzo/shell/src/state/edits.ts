import { createSignal } from "solid-js";
import type { Placed, Result } from "../../../src/protocol.ts";
import { redo, run, undo } from "../api.ts";
import { info } from "./project.ts";
import { selected, setSelected, type Target } from "./selection.ts";

// Counts edits and changes to the files the commands read, so a reader of
// source knows to read again.
export const [revision, setRevision] = createSignal(0);

// What the canvas tells the person, shown until the next edit. `handoff` is
// the text that hands a refused edit to an agent.
export type Notice = { text: string; handoff?: string; undoable?: true };

const [shown, setShown] = createSignal<Notice>();

export const notice = shown;

export function setNotice(text: string | undefined) {
  setShown(text === undefined ? undefined : { text });
}

type Edit = { name: string; params: Record<string, string> };

// The edit, exactly as the canvas asked for it, so an agent makes that change
// and not one it guesses.
function handoffOf(edit: Edit, reason: string): string {
  const params = Object.entries(edit.params).map(([name, value]) => `${name}: ${value}`);

  return [
    `lienzo refused this edit to ${info()?.name ?? "the project"}. Make it in the source by hand.`,
    `Command: ${edit.name}`,
    ...params,
    `Reason: ${reason}`,
  ].join("\n");
}

// The frame and node index of the last selection, which an undo that brings
// back a removed element selects it in.
let anchor: Omit<Target, "at"> | undefined;

function isPlaced(data: unknown): data is Placed {
  return typeof data === "object" && data !== null && "at" in data;
}

function place({ at }: Placed) {
  const current = selected();
  if (current) anchor = { frame: current.frame, index: current.index };

  setSelected(at === null || !anchor ? undefined : { ...anchor, at });
}

async function settle(pending: Promise<Result>, edit?: Edit): Promise<Result> {
  const result = await pending;

  if (result.ok && isPlaced(result.data)) place(result.data);

  if (!result.ok) {
    setShown({ text: result.reason, handoff: edit && handoffOf(edit, result.reason) });
  } else {
    // A removal is the one edit that takes code out of sight, so the canvas
    // says so and offers the way back.
    setShown(
      edit?.name === "element.remove" ? { text: "Elemento eliminado.", undoable: true } : undefined,
    );
  }
  setRevision((count) => count + 1);

  return result;
}

export function apply(name: string, params: Record<string, string>) {
  return settle(run(name, params), { name, params });
}

export function stepBack() {
  return settle(undo());
}

export function stepForward() {
  return settle(redo());
}
