import { createSignal } from "solid-js";

// What the pointer is doing to the canvas, from the press until it has landed.
// There is one at a time. Escape cancels it, and the other keys wait for its
// end, so nothing changes the selection or the source under it.
export type Gesture = { cancel(): unknown };

let current: Gesture | undefined;
const [isGesturing, setIsGesturing] = createSignal(false);
export { isGesturing };

export function cancelGesture() {
  const cancelled = current;
  endGesture(cancelled);
  void cancelled?.cancel();
}

// Takes the place of one that still goes on.
export function beginGesture(gesture: Gesture) {
  cancelGesture();
  current = gesture;
  setIsGesturing(true);
}

// Does nothing once another has begun.
export function endGesture(gesture: Gesture | undefined) {
  if (gesture !== current) return;

  current = undefined;
  setIsGesturing(false);
}
