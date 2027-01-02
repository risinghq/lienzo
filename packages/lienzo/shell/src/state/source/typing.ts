import { createSignal } from "solid-js";
import type { Events } from "../../../../src/bridge/protocol.ts";
import type { TextData } from "../../../../src/protocol.ts";
import { read } from "../../api.ts";
import { ask, tell } from "../frames/bridge.ts";
import { apply } from "./edits.ts";
import { documents } from "../frames/frames.ts";
import { setNotice, showRefusal } from "../link/notice.ts";
import { selected } from "../frames/selection.ts";
import { source } from "../link/source.ts";
import { expected } from "./texts.ts";

type Writing = Events["writing"] & { frame: string };

// The text a person types over in a page now.
const [writing, setWriting] = createSignal<Writing>();
export const isWriting = () => writing() !== undefined;
export const writingIn = () => writing()?.frame;

// What was opened, and where the source states it, until it is written.
type Opened = { event: Events["writing"]; place: Promise<string | undefined> };
const opened = new Map<string, Opened>();
const keyOf = (frame: string, id: number) => `${frame} ${id}`;

// Where the source states the text. When that is not one place, says why.
async function placeOf({ ref, text }: Writing): Promise<string | undefined> {
  if (source !== "live") {
    setNotice("This canvas only shows the page. Its text cannot be changed here.");
    return undefined;
  }
  if (ref.at === "") {
    setNotice("This text is not part of the project's source.");
    return undefined;
  }

  const result = await read("text.get", { at: ref.at, shown: JSON.stringify([text]) });
  if (!result.ok) {
    showRefusal(result.reason);
    return undefined;
  }

  const piece = (result.data as TextData).pieces.find((one) => one.text === text);
  const place = expected(piece?.places ?? []);
  if (!place) {
    setNotice(
      piece
        ? "This text is written in several places. Choose one under Element text."
        : "No file of the project states this text as it is shown.",
    );
  }

  return place?.at;
}

export function began(frame: string, event: Events["writing"]) {
  const now = { frame, ...event };
  setWriting(now);

  const place = placeOf(now).catch(() => undefined);
  opened.set(keyOf(frame, event.id), { event, place });
  // It stays open to be typed in while the place is looked for.
  void place.then((found) => {
    if (!found) tell(frame, "endWriting", { id: event.id, keep: false });
  });
}

export async function ended(frame: string, { id, text }: Events["wrote"]) {
  const now = writing();
  if (now?.frame === frame && now.id === id) setWriting(undefined);

  const key = keyOf(frame, id);
  const { event, place } = opened.get(key) ?? {};
  opened.delete(key);
  const written = await place;
  if (!event || text === null || !written) return;

  const params = { at: event.ref.at, from: event.text, text, place: written };
  const result = await apply("text.set", params).catch(() => undefined);
  tell(frame, "endWriting", { id, keep: result?.ok ?? false });
}

// A page that loads again has no field open.
export function forgetWriting(frame: string) {
  if (writing()?.frame === frame) setWriting(undefined);
}

export function writeSelected() {
  const target = selected();
  if (!target) return;

  documents.get(target.frame)?.focus();
  void ask(target.frame, "write", { ref: target }).catch(() => undefined);
}
