import { createStore } from "solid-js/store";

const [hidden, setHiddenIn] = createStore<Record<string, string[] | undefined>>({});

export const hiddenIn = (frame: string): string[] => hidden[frame] ?? [];

export const isHidden = (frame: string, at: string): boolean => hiddenIn(frame).includes(at);

export function remember(frame: string, at: string, hide: boolean) {
  const others = hiddenIn(frame).filter((one) => one !== at);
  setHiddenIn(frame, hide ? [...others, at] : others);
}
