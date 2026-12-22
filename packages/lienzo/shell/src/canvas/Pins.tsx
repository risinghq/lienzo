import { For, Index } from "solid-js";
import type { Ref } from "../../../src/bridge/protocol.ts";
import { notesOn, setShownNote } from "../state/notes.ts";
import { setPanel } from "../state/panel.ts";

const SIZE = 18;

// Where an element's top left corner is on the screen. Its label starts there,
// so the pin stands to the left of it.
export type Pin = { ref: Ref; x: number; y: number };

export function Pins(props: { pins: Pin[] }) {
  return (
    <Index each={props.pins}>
      {(pin) => (
        <div
          class="absolute flex"
          style={{ left: `${pin().x}px`, top: `${pin().y}px`, transform: "translate(-100%, -50%)" }}
        >
          <For each={notesOn(pin().ref)}>
            {(note) => (
              <button
                type="button"
                class="pointer-events-auto flex items-center justify-center rounded-full bg-accent font-semibold text-on-accent"
                style={{
                  height: `${SIZE}px`,
                  "min-width": `${SIZE}px`,
                  padding: "0 4px",
                  "font-size": "10px",
                }}
                title={note.thread[0]?.text}
                aria-label={`Note ${note.id}`}
                data-pin={note.id}
                onClick={() => {
                  setPanel("notes");
                  setShownNote(note.id);
                }}
              >
                {note.id}
              </button>
            )}
          </For>
        </div>
      )}
    </Index>
  );
}
