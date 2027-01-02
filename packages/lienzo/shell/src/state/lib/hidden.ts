import { createStore } from "solid-js";

const [hidden, setHiddenIn] = createStore<Record<string, string[] | undefined>>({});

export const hiddenIn = (frame: string): string[] => hidden[frame] ?? [];

export const isHidden = (frame: string, at: string): boolean => hiddenIn(frame).includes(at);

export function remember(frame: string, at: string, hide: boolean) {
  setHiddenIn((draft) => {
    const others = (draft[frame] ?? []).filter((one) => one !== at);
    draft[frame] = hide ? [...others, at] : others;
  });
}
