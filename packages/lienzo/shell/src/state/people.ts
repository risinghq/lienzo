import { createEffect, createMemo, createSignal } from "solid-js";
import type { Events, Ref } from "../../../src/bridge/protocol.ts";
import type { Person, PersonOn, Presence } from "../../../src/protocol.ts";
import { say } from "../api.ts";
import { tell } from "./bridge.ts";
import { addFrame, documents, frames } from "./frames.ts";
import type { Frame } from "./frame-layout.ts";
import { canvas } from "./pictures.ts";
import { reveal } from "./reveal.ts";
import { selected } from "./selection.ts";
import { gitName, login } from "./source.ts";
import { STILL_BELOW_ZOOM } from "./tier.ts";
import { fitFrames } from "./view.ts";

const KEY = "lienzo.name";
const APART_MS = 100;

// The other people at the canvas, as the server last told.
const [others, setOthers] = createSignal<Person[]>([]);
export { others, setOthers };

export const setPerson = (person: Person) =>
  setOthers((list) => list.map((one) => (one.id === person.id ? person : one)));

export function nameOf({ id, name, guest }: Person): string {
  if (guest) return name ? `${name} (guest)` : `Guest ${id}`;

  return name || `Person ${id}`;
}

// Away from the blue of the selection and the green of the agents.
const HUES = [350, 45, 300, 135, 215, 90];

// As dark as white text on it needs.
export const colorOf = ({ id }: Person) => `oklch(50% 0.17 ${HUES[(id - 1) % HUES.length]})`;

// The server puts the login of someone signed in over any name sent here.
const [name, setName] = createSignal(login ?? localStorage.getItem(KEY) ?? gitName ?? "");
export { name };

export function rename(next: string) {
  setName(next.trim());
  localStorage.setItem(KEY, name());
}

// Where this person's pointer is in a page.
type Pointed = { frame: string } & NonNullable<Events["pointer"]>;
const [pointed, setPointed] = createSignal<Pointed>();

// The page the pointer left can tell so after the page it came to did.
export function pointedIn(frame: string, pointer: Events["pointer"]) {
  if (pointer) setPointed({ frame, ...pointer });
  else setPointed((now) => (now?.frame === frame ? undefined : now));
}

function placeIn(frame: string, { at, index }: Ref): PersonOn | null {
  const shown = frames.find(({ id }) => id === frame);

  return shown ? { path: shown.path, width: shown.width, ref: { at, index } } : null;
}

function presence(): Presence {
  const [at, target] = [pointed(), selected()];
  const place = at && placeIn(at.frame, at.ref);

  return {
    name: name(),
    pointer: place ? { ...place, x: at.x, y: at.y } : null,
    selected: target ? placeIn(target.frame, target) : null,
  };
}

let isSaying = false;
let next: Presence | undefined;

// One request at a time, so a late one never puts an old place over a new one.
async function sayLatest(latest: Presence) {
  next = latest;
  if (isSaying) return;
  isSaying = true;

  while (next) {
    const now = next;
    next = undefined;
    await say(canvas, now);
    await new Promise((resolve) => setTimeout(resolve, APART_MS));
  }

  isSaying = false;
}

// The server lists a canvas once it has said who is at it.
export const introduce = () => void sayLatest(presence());

const isShared = createMemo(() => others().length > 0);

// A page that just started has not heard.
export function askPointer(frame: string) {
  if (isShared()) tell(frame, "point", { on: true });
}

export function followPeople() {
  createEffect(isShared, (on) => {
    for (const frame of documents.keys()) tell(frame, "point", { on });
    if (!on) setPointed(undefined);
  });

  // Alone, nothing is sent.
  createEffect(
    () => (isShared() ? presence() : undefined),
    (now) => {
      if (now) void sayLatest(now);
    },
  );
}

// The frame that shows the same page, at the width nearest to theirs.
export function frameFor({ path, width }: PersonOn): Frame | undefined {
  const far = (frame: Frame) => Math.abs(frame.width - width);

  return frames
    .filter((frame) => frame.path === path)
    .toSorted((one, other) => far(one) - far(other))[0];
}

export const isSameRef = (one: Ref, other: Ref) => one.at === other.at && one.index === other.index;

// The nodes whose boxes say where the others are.
export const peopleOn = (): Ref[] =>
  others().flatMap(({ pointer, selected }) =>
    [pointer, selected].flatMap((place) => place?.ref ?? []),
  );

export const placeOf = ({ pointer, selected }: Person): PersonOn | null => pointer ?? selected;

// Shows what a person is at, in a new frame when no frame has their page.
export async function goTo(person: Person) {
  const place = placeOf(person);
  if (!place) return;

  const open = frameFor(place)?.id;
  const frame = open ?? addFrame(place.path, place.width);
  if (!open) queueMicrotask(() => fitFrames([frame], STILL_BELOW_ZOOM));

  await reveal(frame, place.ref);
}
