import { createSignal } from "solid-js";
import type { Result } from "../../../src/protocol.ts";
import { redo, run, undo } from "../api.ts";
import { clearNotice, offerRestore, showRefusal, type Edit } from "./notice.ts";
import { follow, followMoved, isFollowed, isPlaced, locations } from "./selection.ts";

export const [revision, setRevision] = createSignal(0);

let lastSent: Promise<unknown> = Promise.resolve();

// Requests in flight together can reach the server in any order, and the older
// of two values would then be the one that stays.
function inOrder(send: () => Promise<Result>): Promise<Result> {
  const answered = lastSent.then(send);
  lastSent = answered.catch(() => null);

  return answered;
}

async function settle(send: () => Promise<Result>, edit?: Edit): Promise<Result> {
  const result = await inOrder(send);

  if (result.ok && isPlaced(result.data)) follow(result.data);
  if (result.ok && isFollowed(result.data)) followMoved(result.data);

  if (!result.ok) showRefusal(result.reason, edit);
  else if (edit?.name === "element.remove") offerRestore("Element deleted.");
  else clearNotice();

  setRevision((count) => count + 1);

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

export async function removeSelected() {
  const [only, ...others] = locations();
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
  return settle(undo);
}

export function stepForward() {
  return settle(redo);
}
