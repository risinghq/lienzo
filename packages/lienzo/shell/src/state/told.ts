import { createSignal, type Signal } from "solid-js";

// What the page of each frame last told of one thing, by the frame's id. It is
// held as the page sent it and never in a store: a store hands out proxies, and
// no proxy can be posted back to the page.
export function perFrame<T extends object | true>() {
  const signals = new Map<string, Signal<T | undefined>>();

  function signalOf(frame: string): Signal<T | undefined> {
    const known = signals.get(frame);
    if (known) return known;

    const signal = createSignal<T>();
    signals.set(frame, signal);

    return signal;
  }

  const told = (frame: string): T | undefined => signalOf(frame)[0]();
  const setTold = (frame: string, value: T | undefined) => void signalOf(frame)[1](() => value);

  return [told, setTold] as const;
}
