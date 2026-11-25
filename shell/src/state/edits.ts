import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { redo, run, undo } from "../api.ts";

// Counts edits, so a reader of source knows to read again.
export const [revision, setRevision] = createSignal(0);

// The reason the last edit was refused, shown until the next one.
export const [notice, setNotice] = createSignal<string>();

async function settle(pending: Promise<Result>): Promise<Result> {
  const result = await pending;

  setNotice(result.ok ? undefined : result.reason);
  setRevision((count) => count + 1);

  return result;
}

export function apply(name: string, params: Record<string, string>) {
  return settle(run(name, params));
}

export function stepBack() {
  return settle(undo());
}

export function stepForward() {
  return settle(redo());
}
