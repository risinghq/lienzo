import { createSignal } from "solid-js";
import { isDrawing, setIsDrawing, stopDrawing } from "./area.ts";
import { cancelDrag, isDragging } from "./drag.ts";
import { apply, duplicateSelected, removeSelected, stepBack, stepForward } from "./edits.ts";
import { cancelMoving, moving } from "./moving.ts";
import { setNotice } from "./notice.ts";
import { recording } from "./recorder.ts";
import { selected, selection, setSelected } from "./selection.ts";

export const [holding, setHolding] = createSignal(false);
export const [measuring, setMeasuring] = createSignal(false);

type Shortcut = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey"> & {
  preventDefault?: () => void;
};

function isTyping(event: KeyboardEvent): boolean {
  return Boolean((event.target as Element | null)?.closest("input, textarea, select"));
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
    if (isDrawing()) stopDrawing();
    else if (moving()) cancelMoving();
    else if (isDragging()) void cancelDrag();
    else setSelected(undefined);
  }

  if (event.key === " ") {
    stop();
    setHolding(true);
  }

  // Alone, Alt would move the focus to the browser's menu.
  if (event.key === "Alt") {
    stop();
    setMeasuring(true);
  }

  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (command && key === "z") {
    stop();
    void (event.shiftKey ? stepForward() : stepBack());
  }

  // In a page that records, the key is a visitor's.
  if (key === "a" && !command && !event.altKey && recording() === undefined) {
    stop();
    setIsDrawing(true);
  }

  const target = selected();
  if (!target || target.at === "") return;

  if (event.key === "Delete" || event.key === "Backspace") {
    stop();
    void removeSelected();
  }

  if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    stop();
    const place = event.key === "ArrowUp" ? "earlier" : "later";
    if (selection().length > 1) setNotice("Select one element to move it.");
    else void apply("element.move", { at: target.at, place });
  }

  if (command && key === "d") {
    stop();
    void duplicateSelected();
  }
}

export function onKeyUp(event: Pick<KeyboardEvent, "key">) {
  if (event.key === " ") setHolding(false);
  if (event.key === "Alt") setMeasuring(false);
}

// A window that loses the focus, as to Alt+Tab, never hears the key come up.
export function releaseKeys() {
  setHolding(false);
  setMeasuring(false);
}
