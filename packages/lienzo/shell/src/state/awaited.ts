import { createSignal } from "solid-js";

// The frames whose page is wanted while it does not run, until it is ready.
export const [awaited, setAwaited] = createSignal<string[]>([]);

export function wake(frame: string) {
  if (!awaited().includes(frame)) setAwaited((before) => [...before, frame]);
}

export const awoke = (frame: string) =>
  setAwaited((before) => (before.includes(frame) ? before.filter((one) => one !== frame) : before));
