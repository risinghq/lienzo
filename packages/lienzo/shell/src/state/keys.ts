import { createSignal } from "solid-js";
import { chordOf } from "../../../src/bridge/chord.ts";
import type { Key } from "../../../src/bridge/protocol.ts";
import { actionFor } from "./actions.ts";

export const [holding, setHolding] = createSignal(false);
export const [measuring, setMeasuring] = createSignal(false);

type Pressed = Omit<Key, "type"> & { preventDefault?: () => void };

function isTyping(event: KeyboardEvent): boolean {
  return Boolean((event.target as Element | null)?.closest("input, textarea, select"));
}

const OF_CONTROLS = ["Enter", " ", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

// Whoever walks the panels with the keyboard keeps the keys that press a
// control and leave it. A control that was clicked does not take them.
function isOfControl(event: KeyboardEvent): boolean {
  if ((event.target as Element | null)?.matches('[role="tree"], [role="treeitem"]')) {
    return event.key === "Tab";
  }

  const isPlain = !event.ctrlKey && !event.metaKey && !event.altKey;
  const isFocused = (event.target as Element | null)?.matches(":focus-visible:not(body)") ?? false;

  return isPlain && isFocused && OF_CONTROLS.includes(event.key);
}

// Words selected in a panel are what the browser copies.
const copiesWords = (event: KeyboardEvent) =>
  ["Ctrl+C", "Ctrl+X"].includes(chordOf(event)) && Boolean(getSelection()?.toString());

export function onWindowKeyDown(event: KeyboardEvent) {
  if (!isTyping(event) && !isOfControl(event) && !copiesWords(event)) onKeyDown(event);
}

export function onWindowKeyUp(event: KeyboardEvent) {
  onKeyUp(event);
}

export function onKeyDown(event: Pressed) {
  const stop = () => event.preventDefault?.();

  if (event.key === " ") {
    stop();
    setHolding(true);
  }

  // Alone, Alt would move the focus to the browser's menu.
  if (event.key === "Alt") {
    stop();
    setMeasuring(true);
  }

  const action = actionFor(chordOf(event));
  if (!action) return;

  stop();
  void action.run();
}

export function onKeyUp(event: Pick<Key, "key">) {
  if (event.key === " ") setHolding(false);
  if (event.key === "Alt") setMeasuring(false);
}

// A window that loses the focus, as to Alt+Tab, never hears the key come up.
export function releaseKeys() {
  setHolding(false);
  setMeasuring(false);
}
