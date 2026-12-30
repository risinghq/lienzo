import { createSignal } from "solid-js";
import type { CodeData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { apply, removeSelected } from "./edits.ts";
import { setNotice, showRefusal } from "./notice.ts";
import { addresses, selected } from "./selection.ts";

// The last copy. A paste can be asked for before the copy was read.
const [copy, setCopy] = createSignal<Promise<CodeData | undefined>>();

export const hasCopy = () => copy() !== undefined;

async function codeAt([at, ...others]: string[]): Promise<CodeData | undefined> {
  if (at === undefined) return undefined;

  const answer = await read("element.code", { at, with: JSON.stringify(others) });
  if (!answer.ok) {
    showRefusal(answer.reason);
    return undefined;
  }

  const data = answer.data as CodeData;
  // The canvas keeps its own copy: a browser can refuse this one, as it does
  // while a frame has the focus, or ask about it first.
  void navigator.clipboard?.writeText(data.code).catch(() => {});

  return data;
}

async function copyOf(elements: string[]): Promise<CodeData | undefined> {
  const before = copy();
  const reading = codeAt(elements);
  setCopy(() => reading);

  const code = await reading;
  if (!code && copy() === reading) setCopy(() => before);

  return code;
}

export async function copySelected() {
  const elements = addresses();
  const code = await copyOf(elements);
  if (!code) return;

  setNotice(elements.length > 1 ? `${elements.length} elements copied.` : "Element copied.");
}

export async function cutSelected() {
  const elements = addresses();
  if (await copyOf(elements)) await removeSelected(elements);
}

export async function paste(place: "after" | "inside") {
  const at = selected()?.at;
  if (!at) {
    setNotice("Select an element to paste next to it.");
    return;
  }

  const copied = await copy();
  if (copied) await apply("element.paste", { at, place, ...copied });
}
