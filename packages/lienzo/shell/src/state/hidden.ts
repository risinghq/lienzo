import { createStore } from "solid-js/store";

// The elements each frame's page hides, by `at`. The bridge holds the rule in
// its page, which a full reload drops, so the canvas keeps the list and tells
// the bridge again when the page is ready.
const [hidden, setHiddenIn] = createStore<Record<string, string[] | undefined>>({});

export const hiddenIn = (frame: string): string[] => hidden[frame] ?? [];

export const isHidden = (frame: string, at: string): boolean => hiddenIn(frame).includes(at);

export function remember(frame: string, at: string, hide: boolean) {
  const others = hiddenIn(frame).filter((one) => one !== at);
  setHiddenIn(frame, hide ? [...others, at] : others);
}
