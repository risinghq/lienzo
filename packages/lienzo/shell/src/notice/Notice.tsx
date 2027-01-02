import { X } from "lucide";
import { For, Show } from "solid-js";
import { IconButton } from "../parts/IconButton.tsx";
import { stepBack } from "../state/source/edits.ts";
import { showNote } from "../state/features/notes.ts";
import { clearNotice, notice } from "../state/link/notice.ts";
import { Handoff } from "./Handoff.tsx";

const onInk = "rounded-md bg-panel/15 px-2 py-0.5 font-medium hover:bg-panel/25";

// The region is always there: a screen reader reads what comes into one that it
// already knows.
export function Notice() {
  return (
    <div
      role="status"
      class="pointer-events-none fixed inset-x-3 bottom-16 z-30 flex justify-center"
    >
      <Show when={notice()}>
        {(shown) => (
          <div
            data-notice
            data-enter="rise"
            class="pointer-events-auto flex max-w-[36rem] min-w-0 items-start gap-2 rounded-lg bg-ink py-2.5 pr-2 pl-3.5 text-panel shadow-lg"
          >
            <div class="min-w-0 wrap-break-word">
              {shown().text}
              <Show when={shown().undoable}>
                <button type="button" class={`ml-3 ${onInk}`} onClick={() => void stepBack()}>
                  Restore
                </button>
              </Show>
              <Show when={shown().note}>
                {(id) => (
                  <button
                    type="button"
                    class={`ml-3 ${onInk}`}
                    onClick={() => {
                      showNote(id());
                      clearNotice();
                    }}
                  >
                    Show note
                  </button>
                )}
              </Show>
              <For each={shown().tokens?.names ?? []}>
                {(name) => (
                  <button
                    type="button"
                    class={`ml-3 ${onInk}`}
                    onClick={() => shown().tokens?.use(name)}
                  >
                    Use {name}
                  </button>
                )}
              </For>
              <Show when={shown().handoff} keyed>
                {(text) => <Handoff text={text} at={shown().at} />}
              </Show>
            </div>

            <IconButton
              icon={X}
              label="Dismiss"
              class="-my-1 text-panel/70 hover:bg-panel/25 hover:text-panel active:bg-panel/35"
              onClick={clearNotice}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
