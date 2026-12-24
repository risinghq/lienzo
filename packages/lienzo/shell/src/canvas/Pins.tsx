import { For, Index } from "solid-js";
import { notes, showNote } from "../state/notes.ts";

const SIZE = 18;

// The numbers of the notes on one element or area, and where its top left
// corner is on the screen. An element's label starts there, so the pin stands
// to the left of it.
export type Pin = { ids: number[]; x: number; y: number };

export function Pins(props: { pins: Pin[] }) {
  return (
    <Index each={props.pins}>
      {(pin) => (
        <div
          class="absolute flex"
          style={{ left: `${pin().x}px`, top: `${pin().y}px`, transform: "translate(-100%, -50%)" }}
        >
          <For each={pin().ids}>
            {(id) => (
              <button
                type="button"
                class="pointer-events-auto flex items-center justify-center rounded-full bg-accent font-semibold text-on-accent"
                style={{
                  height: `${SIZE}px`,
                  "min-width": `${SIZE}px`,
                  padding: "0 4px",
                  "font-size": "10px",
                }}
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
    </Index>
  );
}
