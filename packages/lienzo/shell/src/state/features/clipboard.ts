import { createSignal } from "solid-js";
import type { CodeData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { apply, removeSelected } from "../source/edits.ts";
import { imagesIn, keep } from "../source/images.ts";
import { imageItem, putBy } from "../gestures/moving.ts";
import { setNotice, showRefusal } from "../link/notice.ts";
import { addresses, selected } from "../frames/selection.ts";

// The last copy. A paste can be asked for before the copy was read.
const [copy, setCopy] = createSignal<Promise<CodeData | undefined>>();

export const hasCopy = () => copy() !== undefined;

// Whether nothing newer can be on the clipboard of the system: only outside the
// canvas is something else copied.
let isNewest = false;
export const holdsNewest = () => hasCopy() && isNewest;
export const leftWindow = () => (isNewest = false);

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
  if (code) isNewest = true;
  else if (copy() === reading) setCopy(() => before);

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

// What the browser pastes: an image copied elsewhere, or else the last copy of
// an element.
export function pasteFrom(data: DataTransfer | null) {
  const [image] = imagesIn(data);
  if (!image) return hasCopy() ? void paste("after") : undefined;

  const target = selected();
  if (target?.at) void putBy({ item: imageItem(() => keep(image)) }, target);
  else setNotice("Select an element to paste the image after it.");
}
