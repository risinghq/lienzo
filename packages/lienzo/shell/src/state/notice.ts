import { createSignal } from "solid-js";
import { info } from "./project.ts";

export type Notice = { text: string; handoff?: string; undoable?: true };

export type Edit = { name: string; params: Record<string, string> };

const [shown, setShown] = createSignal<Notice>();

export const notice = shown;

export function setNotice(text: string | undefined) {
  setShown(text === undefined ? undefined : { text });
}

export function clearNotice() {
  setShown(undefined);
}

export function offerRestore(text: string) {
  setShown({ text, undoable: true });
}

export function showRefusal(reason: string, edit?: Edit) {
  setShown({ text: reason, handoff: edit && handoffOf(edit, reason) });
}

function handoffOf(edit: Edit, reason: string): string {
  const params = Object.entries(edit.params).map(([name, value]) => `${name}: ${value}`);

  return [
    `lienzo refused this edit to ${info()?.name ?? "the project"}. Make it in the source by hand.`,
    `Command: ${edit.name}`,
    ...params,
    `Reason: ${reason}`,
  ].join("\n");
}
