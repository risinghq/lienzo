import { For } from "solid-js";
import { notes, showNote } from "../state/features/notes.ts";

// The numbers of the notes on one element or area, and where its top left
// corner is on the screen. An element's label starts there, so the pin stands
// to the left of it.
export type Pin = { ids: number[]; x: number; y: number };

export function Pins(props: { pins: Pin[] }) {
  return (
    <For keyed={false} each={props.pins}>
      {(pin) => (
        <div
          class="absolute flex"
          style={{ left: `${pin().x}px`, top: `${pin().y}px`, transform: "translate(-100%, -50%)" }}
        >
          <For each={pin().ids}>
            {(id) => (
              <button
                type="button"
                class="pointer-events-auto grid h-5 min-w-5 place-items-center rounded-full rounded-br-sm bg-accent px-1 text-tag font-semibold text-on-accent shadow-md ring-2 ring-white"
                title={notes().find((note) => note.id === id)?.thread[0]?.text}
                aria-label={`Note ${id}`}
                data-pin={id}
                onClick={() => showNote(id)}
              >
                {id}
              </button>
            )}
          </For>
        </div>
      )}
    </For>
  );
}
