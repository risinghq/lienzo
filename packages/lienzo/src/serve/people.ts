import type { ServerResponse } from "node:http";
import { PEOPLE, PERSON, type Person, type PersonOn, type Presence } from "../protocol.ts";

const LONGEST_NAME = 40;
const LONGEST_PATH = 2_000;
const LONGEST_AT = 1_000;

const isText = (value: unknown, longest: number): value is string =>
  typeof value === "string" && value.length <= longest;

const isShare = (value: unknown): value is number =>
  typeof value === "number" && value >= 0 && value <= 1;

function placeIn(value: unknown): PersonOn | undefined {
  const { path, width, ref } = (value ?? {}) as Partial<PersonOn>;
  const { at, index } = ref ?? {};
  if (!isText(path, LONGEST_PATH) || !isText(at, LONGEST_AT)) return undefined;
  if (!Number.isFinite(width) || !Number.isInteger(index) || index! < 0) return undefined;

  return { path, width: width!, ref: { at, index: index! } };
}

// What someone sent, with nothing in it that others should not get. One wrong
// place is no place.
export function presenceIn(body: Record<string, unknown>): Presence {
  const { name, pointer, selected } = body;
  const { x, y } = (pointer ?? {}) as { x?: unknown; y?: unknown };
  const pointed = placeIn(pointer);

  return {
    name: typeof name === "string" ? name.trim().slice(0, LONGEST_NAME) : "",
    pointer: pointed && isShare(x) && isShare(y) ? { ...pointed, x, y } : null,
    selected: placeIn(selected) ?? null,
  };
}

const said = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

// The people at the canvases of one dev server. Each hears where the others are
// on its canvas's own stream. A canvas is known by its secret id here, and to
// the others by a number, which it keeps when its stream breaks and opens again.
export function people() {
  const streams = new Map<string, ServerResponse>();
  const numbers = new Map<string, number>();
  const present = new Map<string, Person>();

  const besides = (canvas: string) =>
    [...present].flatMap(([one, person]) => (one === canvas ? [] : [person]));

  function tellList() {
    for (const [canvas, stream] of streams) stream.write(said(PEOPLE, besides(canvas)));
  }

  function join(canvas: string, stream: ServerResponse) {
    if (!canvas) return;

    streams.set(canvas, stream);
    stream.write(said(PEOPLE, besides(canvas)));

    stream.on("close", () => {
      // One that lost its stream may have opened the next already.
      if (streams.get(canvas) !== stream) return;
      streams.delete(canvas);
      if (present.delete(canvas)) tellList();
    });
  }

  // A person is in the list from the first time they say where they are.
  function say(canvas: string, presence: Omit<Person, "id">) {
    if (!streams.has(canvas)) return;

    const id = numbers.get(canvas) ?? numbers.size + 1;
    numbers.set(canvas, id);
    const isNew = !present.has(canvas);
    const person = { id, ...presence };
    present.set(canvas, person);
    if (isNew) return tellList();

    for (const [one, stream] of streams) if (one !== canvas) stream.write(said(PERSON, person));
  }

  return { join, say };
}
