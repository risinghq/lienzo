import { createSignal } from "solid-js";
import type { Result } from "../../../../src/protocol.ts";
import { answered } from "./edits.ts";

export type Literal = string | number | boolean | null;

// `from` is the first count of answered edits whose reads hold the value. It is
// missing until the edit is answered.
type Wanted = { value: Literal; from?: number };

const [wanted, setWanted] = createSignal<ReadonlyMap<string, Wanted>>(new Map());

function put(key: string, value: Wanted | undefined) {
  setWanted((all) => {
    const next = new Map(all);
    if (value) next.set(key, value);
    else next.delete(key);

    return next;
  });
}

// A draft that is no JSON is refused by the edit, and shows as typed until then.
function literalOf(json: string | undefined): Literal {
  if (json === undefined) return null;

  try {
    return JSON.parse(json) as Literal;
  } catch {
    return json;
  }
}

// What a control shows: the value last set there, until a read that began after
// the edit was answered. An older read still holds the value from before, and a
// click on that one would set the opposite of what the person meant. `began` is
// `answered()` from when the read of `value` began.
export function shownValue(key: string, value: Literal, began: number): Literal {
  const last = wanted().get(key);
  const isAhead = last && (last.from === undefined || began < last.from);

  return isAhead ? last.value : value;
}

// Sends the edit that sets a control's value, given as JSON or as nothing to
// leave it out. A refused one shows the source's value again.
export async function setWantedValue(
  key: string,
  json: string | undefined,
  send: () => Promise<Result>,
) {
  const value: Wanted = { value: literalOf(json) };
  put(key, value);

  let isWritten = false;
  try {
    isWritten = (await send()).ok;
  } finally {
    // A later value of the same control waits for its own answer.
    if (wanted().get(key) === value) {
      put(key, isWritten ? { ...value, from: answered() } : undefined);
    }
  }
}
