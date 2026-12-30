import { createSignal } from "solid-js";

// The frames whose page is wanted while it does not run, until it is ready. A
// computation that asks a page wakes it, so it may write here.
export const [awaited, setAwaited] = createSignal<string[]>([], { ownedWrite: true });

export function wake(frame: string) {
  setAwaited((before) => (before.includes(frame) ? before : [...before, frame]));
}

export const awoke = (frame: string) =>
  setAwaited((before) => (before.includes(frame) ? before.filter((one) => one !== frame) : before));
