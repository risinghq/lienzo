import { createSignal } from "solid-js";
import { cancelDrag, isDragging } from "./drag.ts";
import { apply, stepBack, stepForward } from "./edits.ts";
import { selected, setSelected } from "./selection.ts";

export const [holding, setHolding] = createSignal(false);

type Shortcut = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey"> & {
  preventDefault?: () => void;
};

function isTyping(event: KeyboardEvent): boolean {
  return Boolean((event.target as Element | null)?.closest("input, textarea"));
}

export function onWindowKeyDown(event: KeyboardEvent) {
  if (!isTyping(event)) onKeyDown(event);
}

export function onWindowKeyUp(event: KeyboardEvent) {
  onKeyUp(event);
}

export function onKeyDown(event: Shortcut) {
  const stop = () => event.preventDefault?.();

  if (event.key === "Escape") {
    if (isDragging()) void cancelDrag();
    else setSelected(undefined);
  }

  if (event.key === " ") {
    stop();
    setHolding(true);
  }

  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (command && key === "z") {
    stop();
    void (event.shiftKey ? stepForward() : stepBack());
  }

  const target = selected();
  if (!target || target.at === "") return;

  if (event.key === "Delete" || event.key === "Backspace") {
    stop();
    void apply("element.remove", { at: target.at });
  }

  if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    stop();
    const place = event.key === "ArrowUp" ? "earlier" : "later";
    void apply("element.move", { at: target.at, place });
  }

  if (command && key === "d") {
    stop();
    void apply("element.duplicate", { at: target.at });
  }
}

export function onKeyUp(event: Pick<KeyboardEvent, "key">) {
  if (event.key === " ") setHolding(false);
}
