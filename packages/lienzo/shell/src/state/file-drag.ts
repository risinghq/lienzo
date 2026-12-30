import { createSignal } from "solid-js";
import { isInPast } from "./steps.ts";

// Whether a file from outside the browser is dragged over the canvas.
const [isOverCanvas, setIsOverCanvas] = createSignal(false);
export { isOverCanvas };

// A page tells this too, since the canvas hears nothing of what is over one.
// A page of the past takes no edit.
export function filesCame() {
  if (!isInPast()) setIsOverCanvas(true);
}

export const filesLeft = () => setIsOverCanvas(false);
