import {
  Redo2 as Redo,
  Search,
  SquareDashedMousePointer as SquareDashed,
  Undo2 as Undo,
} from "lucide";
import { IconButton } from "../parts/IconButton.tsx";
import { TipButton } from "../parts/Tooltip.tsx";
import { keysOf } from "../state/actions.ts";
import { isDrawing, startDrawing, stopDrawing } from "../state/gestures/area.ts";
import { stepBack, stepForward } from "../state/source/edits.ts";
import { setIsFinding } from "../state/lib/palette.ts";
import { fit, onCanvasWheel, view } from "../state/frames/view.ts";
import { AddFrame } from "./AddFrame.tsx";
import { Keys } from "./Keys.tsx";

const Divider = () => <span class="mx-1 h-4 w-px bg-line" />;

// The bar has nothing to scroll, so a wheel over it moves the canvas. Its popovers are its
// children in the document, and they scroll on their own.
function onWheel(event: WheelEvent) {
  const isInPopover = (event.target as Element).closest("[popover]") !== null;

  if (!isInPopover) onCanvasWheel(event);
}

// What acts on the canvas as a whole.
export function Tools() {
  const zoomed = () => `${Math.round(view().zoom * 100)}%`;

  return (
    <div
      ref={(node) => node.addEventListener("wheel", onWheel, { passive: false })}
      role="toolbar"
      aria-label="Canvas"
      class="card fixed bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 p-1"
    >
      <AddFrame />
      <IconButton
        icon={SquareDashed}
        label="Draw an area"
        tip="Draw a box on a page and write what should change in it"
        keys={keysOf("draw")}
        aria-pressed={isDrawing() ? "true" : "false"}
        onClick={() => (isDrawing() ? stopDrawing() : startDrawing())}
      />

      <Divider />

      <IconButton icon={Undo} label="Undo" keys={keysOf("undo")} onClick={stepBack} />
      <IconButton icon={Redo} label="Redo" keys={keysOf("redo")} onClick={stepForward} />

      <Divider />

      <TipButton
        class="h-7 w-12 rounded-md text-small text-muted tabular-nums hover:bg-raised hover:text-ink"
        aria-label={`Fit to window, now at ${zoomed()}`}
        tip={{ text: "Fit to window", keys: keysOf("fit") }}
        onClick={fit}
      >
        {zoomed()}
      </TipButton>
      <IconButton
        icon={Search}
        label="Find a command"
        keys={keysOf("find")}
        onClick={() => setIsFinding(true)}
      />
      <Keys />
    </div>
  );
}
