import { Show } from "solid-js";
import { stepBack } from "../state/edits.ts";
import { showNote } from "../state/notes.ts";
import { clearNotice, notice } from "../state/notice.ts";
import { Handoff } from "./Handoff.tsx";

const onInk = "rounded-md bg-panel/15 px-2 py-0.5 font-medium hover:bg-panel/25";

export function Notice() {
  return (
    <Show when={notice()}>
      {(shown) => (
        <div
          data-notice
          role="status"
          class="fixed bottom-16 left-1/2 z-30 w-max max-w-[min(36rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-lg bg-ink px-3.5 py-2.5 text-panel shadow-lg"
        >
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
          <Show when={shown().handoff} keyed>
            {(text) => <Handoff text={text} at={shown().at} />}
          </Show>
        </div>
      )}
    </Show>
  );
}
