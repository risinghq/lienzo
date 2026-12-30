import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { restoreFrames } from "./frames.ts";
import { inOrder, step } from "./history.ts";
import { clearNotice, offerRestore, showRefusal, type Edit } from "./notice.ts";
import { follow, followMoved, isFollowed, isPlaced, locations } from "./selection.ts";

const [revision, setRevision] = createSignal(0);
export { revision };
export const bumpRevision = () => setRevision((count) => count + 1);

let sent = 0;
let answers = 0;

export const isEditing = () => sent > 0;
// How many edits of this canvas were answered. Each can move the selection.
export const answered = () => answers;

async function settle(send: () => Promise<Result>, edit?: Edit): Promise<Result> {
  sent++;
  const result = await inOrder(send).finally(() => {
    sent--;
    answers++;
  });

  if (result.ok && isPlaced(result.data)) follow(result.data);
  if (result.ok && isFollowed(result.data)) followMoved(result.data);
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

  if (!result.ok) showRefusal(result.reason, edit);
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

// Several calls as one undo step, which the selected elements outlive.
export function applyTogether(calls: Edit[]) {
  return apply("transaction", {
    calls: JSON.stringify(calls),
    follow: JSON.stringify(locations()),
  });
}

export function duplicateSelected() {
  const [only, ...others] = locations();
  if (only === undefined) return undefined;
  if (others.length === 0) return apply("element.duplicate", { at: only });

  return applyTogether(
    [only, ...others].map((at) => ({ name: "element.duplicate", params: { at } })),
  );
}

export async function removeSelected(places = locations()) {
  const [only, ...others] = places;
  if (only === undefined) return;
  if (others.length === 0) {
    await apply("element.remove", { at: only });
    return;
  }

  const calls = [only, ...others].map((at) => ({ name: "element.remove", params: { at } }));
  const result = await applyTogether(calls);
  if (result.ok) offerRestore(`${calls.length} elements deleted.`);
}

export function stepBack() {
  return settle(() => step("undo"));
}

export function stepForward() {
  return settle(() => step("redo"));
}
