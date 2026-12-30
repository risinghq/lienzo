import { Keyboard } from "lucide";
import { For } from "solid-js";
import { IconButton } from "../parts/IconButton.tsx";
import { ACTIONS, written, type Action, type Group } from "../state/actions.ts";

type Line = [does: string, keys: string];

// What the pointer does, which no command names.
const GESTURES: Line[] = [
  ["Select one more", "Shift click"],
  ["Measure distances", "Hold Alt"],
  ["Move the canvas", "Space drag"],
  ["Zoom", "Ctrl wheel"],
];

const linesOf = (group: Group): Line[] =>
  Object.values<Action>(ACTIONS).flatMap((action) =>
    action.group === group && action.keys ? [[action.label, written(action.keys[0]!)]] : [],
  );

const GROUPS: { name: string; lines: Line[] }[] = [
  { name: "Selection", lines: linesOf("Selection") },
  { name: "Edit", lines: linesOf("Edit") },
  { name: "View", lines: linesOf("View") },
  { name: "Pointer", lines: GESTURES },
];

export function Keys() {
  return (
    <>
      <IconButton icon={Keyboard} label="Keys" popovertarget="keys" />

      <div
        id="keys"
        popover="auto"
        data-enter="scale"
        class="popover tool-popover max-h-[calc(100vh-5rem)] w-[min(38rem,calc(100vw-1.5rem))] columns-1 gap-8 overflow-y-auto px-4 py-3 sm:columns-2"
      >
        <For each={GROUPS}>
          {({ name, lines }) => (
            <section class="break-inside-avoid pb-3">
              <h3 class="pb-1 font-medium">{name}</h3>
              <dl>
                <For each={lines}>
                  {([does, keys]) => (
                    <div class="flex justify-between gap-3 py-0.5">
                      <dt class="text-muted">{does}</dt>
                      <dd class="shrink-0">{keys}</dd>
                    </div>
                  )}
                </For>
              </dl>
            </section>
          )}
        </For>
      </div>
    </>
  );
}
