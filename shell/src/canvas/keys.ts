import { createSignal } from "solid-js";
import { apply, stepBack, stepForward } from "../state/edits.ts";
import { selected, setSelected } from "../state/selection.ts";

// True while space is down: a drag then moves the canvas, even over a frame.
export const [holding, setHolding] = createSignal(false);

function isTyping(event: KeyboardEvent): boolean {
  const field = (event.target as Element | null)?.closest("input, textarea");

  // A field inside a frame belongs to the page, where the canvas takes keys.
  return Boolean(field) && event.view === window;
}

// The window and every frame send their keys here, so a shortcut works
// wherever the focus is.
export function onKeyDown(event: KeyboardEvent) {
  if (isTyping(event)) return;

  if (event.key === "Escape") setSelected(undefined);

  if (event.key === " ") {
    event.preventDefault();
    setHolding(true);
  }

  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (command && key === "z") {
    event.preventDefault();
    void (event.shiftKey ? stepForward() : stepBack());
  }

  const target = selected();
  if (!target) return;

  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    void apply("element.remove", { at: target.at });
  }

  if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    const place = event.key === "ArrowUp" ? "earlier" : "later";
    void apply("element.move", { at: target.at, place });
  }

  // Ctrl+D would bookmark the page.
  if (command && key === "d") {
    event.preventDefault();
    void apply("element.duplicate", { at: target.at });
  }
}

export function onKeyUp(event: KeyboardEvent) {
  if (event.key === " ") setHolding(false);
}
