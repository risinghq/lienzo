import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { fileOf } from "../../../src/source/location.ts";
import { run, sourceChanged, whereIs } from "../api.ts";
import { restoreFrames } from "./frames.ts";
import { inOrder, step } from "./history.ts";
import { clearNotice, offerRestore, showRefusal, type Edit } from "./notice.ts";
import { afterPreviews } from "./preview.ts";
import { addresses, follow, isPlaced, setSelected } from "./selection.ts";

const [revision, setRevision] = createSignal(0);
export { revision };

const readAgain = () => void setRevision((count) => count + 1);

// An edit is told twice, by its answer and by the change of its file.
export function bumpRevision() {
  sourceChanged();
  afterPreviews(readAgain);
}

let sent = 0;
let answers = 0;

export const isEditing = () => sent > 0;
// How many edits of this canvas were answered. Each can move the selection.
export const answered = () => answers;

// The server may have made the edit and only its answer was lost, so this does
// not say that nothing changed.
const UNANSWERED = {
  ok: false as const,
  reason: "lienzo did not answer. Check the connection, then look whether the edit was made.",
};

// The line of the element a refused edit was to. The refusal is shown without
// it when it cannot be read.
const lineOf = async (at: string | undefined) =>
  (at && (await whereIs(at).catch(() => undefined))) || undefined;

// Never rejects: an edit that got no answer is a refused one.
async function settle(send: () => Promise<Result>, edit?: Edit): Promise<Result> {
  sent++;
  const result = await inOrder(send).catch(() => UNANSWERED);
  sent--;
  answers++;

  if (result.ok && isPlaced(result.data)) follow(result.data);
  if (
    result.ok &&
    typeof result.data === "object" &&
    result.data !== null &&
    "canvasState" in result.data
  ) {
    restoreFrames(
      String(result.data.canvasState),
      "canvasFrom" in result.data ? String(result.data.canvasFrom) : undefined,
    );
  }

  if (result === UNANSWERED) showRefusal(result.reason);
  else if (!result.ok) showRefusal(result.reason, edit, await lineOf(edit?.params.at));
  else if (edit?.name === "element.remove") offerRestore("Element deleted.");
  else clearNotice();

  bumpRevision();

  return result;
}

export function apply(name: string, params: Record<string, string>) {
  return settle(() => run(name, params), { name, params });
}

// A command that edits no source, so a refusal is not one to hand to an agent.
export function send(name: string, params: Record<string, string>) {
  return settle(() => run(name, params));
}

// Elements of one file, as a command that takes several of them wants them.
export function naming([at = "", ...others]: string[]): Record<string, string> {
  return others.length === 0 ? { at } : { at, with: JSON.stringify(others) };
}

// One edit of the elements, however many files they are in.
function applyTo(name: string, elements: string[]) {
  const [only, ...others] = [...Map.groupBy(elements, fileOf).values()].map((ofFile) => ({
    name,
    params: naming(ofFile),
  }));
  if (!only) return undefined;

  return others.length === 0 ? apply(name, only.params) : applyTogether([only, ...others]);
}

// Several calls as one undo step.
export function applyTogether(calls: Edit[]) {
  return apply("transaction", { calls: JSON.stringify(calls) });
}

export const duplicateSelected = () => applyTo("element.duplicate", addresses());

export async function removeSelected(elements = addresses()) {
  const result = await applyTo("element.remove", elements);
  if (!result?.ok || elements.length === 1) return;

  setSelected(undefined);
  offerRestore(`${elements.length} elements deleted.`);
}

export function stepBack() {
  return settle(() => step("undo"));
}

export function stepForward() {
  return settle(() => step("redo"));
}
