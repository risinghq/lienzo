import { createSignal } from "solid-js";
import { info } from "./project.ts";

// Tokens to use in place of a value just written, for as long as it `stands`.
export type TokenOffer = {
  names: string[];
  stands: () => boolean;
  use: (name: string) => void;
};

// `at` is the element a refused edit was to, when it named one.
export type Notice = {
  text: string;
  handoff?: string;
  at?: string;
  undoable?: true;
  note?: number;
  tokens?: TokenOffer;
};

export type Edit = { name: string; params: Record<string, string> };

const [shown, setShown] = createSignal<Notice>();

export function notice(): Notice | undefined {
  const now = shown();

  return now?.tokens && !now.tokens.stands() ? undefined : now;
}

export function setNotice(text: string | undefined) {
  setShown(text === undefined ? undefined : { text });
}

export function clearNotice() {
  setShown(undefined);
}

export function offerRestore(text: string) {
  setShown({ text, undoable: true });
}

// Leaves a notice that holds something to act on.
export function offerNote(text: string, note: number) {
  const now = shown();
  if (!now?.undoable && !now?.handoff) setShown({ text, note });
}

export function offerTokens(value: string, tokens: TokenOffer) {
  setShown({ text: `${value} is the value of a token.`, tokens });
}

// `place` is the line of the element the edit was to.
export function showRefusal(reason: string, edit?: Edit, place?: string) {
  setShown({ text: reason, handoff: edit && handoffOf(edit, reason, place), at: edit?.params.at });
}

function handoffOf(edit: Edit, reason: string, place: string | undefined): string {
  const params = Object.entries(edit.params).map(([name, value]) => `${name}: ${value}`);

  return [
    `lienzo refused this edit to ${info()?.name ?? "the project"}. Make it in the source by hand.`,
    ...(place === undefined ? [] : [`Element: ${place}`]),
    `Command: ${edit.name}`,
    ...params,
    `Reason: ${reason}`,
  ].join("\n");
}
