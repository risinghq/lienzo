import Redo from "lucide-solid/icons/redo-2";
import Search from "lucide-solid/icons/search";
import SquareDashed from "lucide-solid/icons/square-dashed-mouse-pointer";
import Undo from "lucide-solid/icons/undo-2";
import { IconButton } from "../parts/IconButton.tsx";
import { keysOf } from "../state/actions.ts";
import { isDrawing, setIsDrawing, stopDrawing } from "../state/area.ts";
import { stepBack, stepForward } from "../state/edits.ts";
import { setIsFinding } from "../state/palette.ts";
import { fit, onCanvasWheel, view } from "../state/view.ts";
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
        title="Draw a box on a page and write what should change in it (A)"
        aria-pressed={isDrawing()}
        onClick={() => (isDrawing() ? stopDrawing() : setIsDrawing(true))}
      />

      <Divider />

      <IconButton icon={Undo} label="Undo" keys={keysOf("undo")} onClick={stepBack} />
      <IconButton icon={Redo} label="Redo" keys={keysOf("redo")} onClick={stepForward} />

      <Divider />

      <button
        type="button"
        class="h-7 w-12 rounded-md text-small text-muted tabular-nums hover:bg-raised hover:text-ink"
        title={`Fit to window (${keysOf("fit")})`}
        onClick={fit}
      >
        {Math.round(view().zoom * 100)}%
      </button>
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
