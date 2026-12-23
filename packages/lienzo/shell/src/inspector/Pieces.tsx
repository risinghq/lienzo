import { Index, Show } from "solid-js";
import type { TextPiece } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { TextArea } from "../parts/TextField.tsx";
import { apply } from "../state/edits.ts";
import { pieces } from "../state/texts.ts";

function Origin(props: { piece: TextPiece }) {
  const places = () => props.piece.places;

  return (
    <Show when={!props.piece.own}>
      <p class="mt-1 break-all text-muted" style={{ "font-size": "11px" }}>
        {places().length === 1
          ? `Written in ${places()[0]}`
          : `“${props.piece.text}” is written in ${places().length} places, so change it in the code: ${places().join(", ")}`}
      </p>
    </Show>
  );
}

// The text of an element that holds more than text, one field a piece.
export function Pieces(props: { at: string }) {
  return (
    <Show when={pieces().length > 0}>
      <Field label="Element text">
        <div class="flex flex-col gap-2">
          <Index each={pieces()}>
            {(piece) => (
              <div>
                <Show when={piece().places.length === 1}>
                  <TextArea
                    name="piece"
                    aria-label={`Text “${piece().text}”`}
                    rows={1}
                    value={piece().text}
                    onChange={(event) =>
                      apply("text.set", {
                        at: props.at,
                        from: piece().text,
                        text: event.currentTarget.value,
                      })
                    }
                  />
                </Show>
                <Origin piece={piece()} />
              </div>
            )}
          </Index>
        </div>
      </Field>
    </Show>
  );
}
