import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { redo, run, undo } from "../api.ts";
import { info } from "./project.ts";

// Counts edits, so a reader of source knows to read again.
export const [revision, setRevision] = createSignal(0);

// What the canvas tells the person, shown until the next edit. `handoff` is
// the text that hands a refused edit to an agent.
export type Notice = { text: string; handoff?: string };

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

async function settle(pending: Promise<Result>, edit?: Edit): Promise<Result> {
  const result = await pending;

  setShown(
    result.ok
      ? undefined
      : { text: result.reason, handoff: edit && handoffOf(edit, result.reason) },
  );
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
