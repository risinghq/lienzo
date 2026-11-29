import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { redo, run, undo } from "../api.ts";
import { clearNotice, offerRestore, showRefusal, type Edit } from "./notice.ts";
import { follow, isPlaced } from "./selection.ts";

export const [revision, setRevision] = createSignal(0);

async function settle(pending: Promise<Result>, edit?: Edit): Promise<Result> {
  const result = await pending;

  if (result.ok && isPlaced(result.data)) follow(result.data);

  if (!result.ok) showRefusal(result.reason, edit);
  else if (edit?.name === "element.remove") offerRestore("Element deleted.");
  else clearNotice();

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
