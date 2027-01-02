import { createSignal } from "solid-js";
import { chordOf } from "../../../src/bridge/chord.ts";
import type { Key } from "../../../src/bridge/protocol.ts";
import { ACTIONS, actionFor } from "./actions.ts";
import { holdsNewest, leftWindow, pasteFrom } from "./features/clipboard.ts";
import { isGesturing } from "./gestures/gesture.ts";
import { setCopies } from "./gestures/moving.ts";

export const [holding, setHolding] = createSignal(false);
export const [measuring, setMeasuring] = createSignal(false);

type Pressed = Omit<Key, "type"> & { preventDefault?: () => void };

// A field keeps the plain keys and the chords that edit its text. The view and
// the panels answer to theirs from anywhere.
function isOfField(event: KeyboardEvent): boolean {
  const isInField = (event.target as Element | null)?.closest("input, textarea, select");
  if (!isInField) return false;

  const group = actionFor(chordOf(event))?.group;
  const isForCanvas = group === "View" || group === "Panels";

  return !isForCanvas || !(event.ctrlKey || event.metaKey);
}

const OF_CONTROLS = ["Enter", " ", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

// Whoever walks the panels with the keyboard keeps the keys that press a
// control and leave it. A control that was clicked does not take them.
function isOfControl(event: KeyboardEvent): boolean {
  if ((event.target as Element | null)?.matches("[data-frame-name]"))
    return event.key === "Tab" || event.key === " ";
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

// The browser is left to paste, which tells whether an image is there.
const pastesFromElsewhere = (event: KeyboardEvent) => chordOf(event) === "Ctrl+V" && !holdsNewest();

export function onWindowKeyDown(event: KeyboardEvent) {
  if (isOfField(event) || isOfControl(event) || copiesWords(event)) return;

  if (!pastesFromElsewhere(event)) onKeyDown(event);
}

export function onWindowPaste(event: ClipboardEvent) {
  const isInField = (event.target as Element | null)?.closest("input, textarea, [contenteditable]");
  if (event.defaultPrevented || isInField) return;

  event.preventDefault();
  pasteFrom(event.clipboardData);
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
    setCopies(true);
  }

  const action = actionFor(event.key === "Escape" ? "Escape" : chordOf(event));
  if (!action) return;

  stop();
  if (!isGesturing() || action === ACTIONS.leave) void action.run();
}

export function onKeyUp(event: Pick<Key, "key">) {
  if (event.key === " ") setHolding(false);
  if (event.key === "Alt") {
    setMeasuring(false);
    setCopies(false);
  }
}

// A window that loses the focus, as to Alt+Tab, never hears the key come up.
export function onWindowBlur() {
  leftWindow();
  setHolding(false);
  setMeasuring(false);
  setCopies(false);
}
