import Keyboard from "lucide-solid/icons/keyboard";
import { For } from "solid-js";
import { IconButton } from "../parts/IconButton.tsx";

const GESTURES = [
  ["Select one more", "Shift click"],
  ["Measure distances", "Hold Alt"],
  ["Move the canvas", "Space drag"],
  ["Zoom", "Ctrl wheel"],
  ["Ask for a change in an area", "A"],
  ["Undo", "Ctrl Z"],
];

// The keys and gestures no button shows.
export function Keys() {
  return (
    <>
      <IconButton icon={Keyboard} label="Keys" popovertarget="keys" />

      <div id="keys" popover="auto" class="popover tool-popover w-64 px-3 py-2">
        <dl>
          <For each={GESTURES}>
            {([does, keys]) => (
              <div class="flex justify-between gap-3 py-1">
                <dt class="text-muted">{does}</dt>
                <dd>{keys}</dd>
              </div>
            )}
          </For>
        </dl>
      </div>
    </>
  );
}
