import { createSignal } from "solid-js";
import { apply, stepBack, stepForward } from "../state/edits.ts";
import { selected, setSelected } from "../state/selection.ts";

// True while space is down: a drag then moves the canvas, even over a frame.
export const [holding, setHolding] = createSignal(false);

// A key as a shortcut reads it. A key heard in a frame arrives from the
// bridge without a `preventDefault`: the page has done what it must.
type Shortcut = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey"> & {
  preventDefault?: () => void;
};

function isTyping(event: KeyboardEvent): boolean {
  return Boolean((event.target as Element | null)?.closest("input, textarea"));
}

// The canvas window's own keys. A field in a frame belongs to the page, and
// the page's bridge sends the canvas its keys.
export function onWindowKeyDown(event: KeyboardEvent) {
  if (!isTyping(event)) onKeyDown(event);
}

export function onWindowKeyUp(event: KeyboardEvent) {
  onKeyUp(event);
}

// The window and every frame send their keys here, so a shortcut works
// wherever the focus is.
export function onKeyDown(event: Shortcut) {
  const stop = () => event.preventDefault?.();

  if (event.key === "Escape") setSelected(undefined);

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
  // An element the source does not stamp has no source to edit.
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

  // Ctrl+D would bookmark the page.
  if (command && key === "d") {
    stop();
    void apply("element.duplicate", { at: target.at });
  }
}

export function onKeyUp(event: Pick<KeyboardEvent, "key">) {
  if (event.key === " ") setHolding(false);
}
