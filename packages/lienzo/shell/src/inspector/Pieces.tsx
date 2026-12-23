import { createSignal, For, Index, Show } from "solid-js";
import type { TextPiece, TextPlace } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { TextArea } from "../parts/TextField.tsx";
import { apply } from "../state/edits.ts";
import { pieces } from "../state/texts.ts";

const nameOf = ({ at, path }: TextPlace) => [path.join(" › "), at].filter(Boolean).join(", ");

// The only place, or the only likely one. With none or several the user picks.
function expected(places: TextPlace[]): TextPlace | undefined {
  const candidates = places.length > 1 ? places.filter(({ likely }) => likely) : places;

  return candidates.length === 1 ? candidates[0] : undefined;
}

function Piece(props: { at: string; piece: TextPiece }) {
  // A pick holds for the element it was made on: another one may show the same
  // words from another place.
  const [pick, setPick] = createSignal<{ element: string; place: string }>();
  const places = () => props.piece.places;
  const picked = () =>
    pick()?.element === props.at ? places().find((place) => place.at === pick()?.place) : undefined;
  const place = () => picked() ?? expected(places());

  function change(text: string) {
    const written = place();
    if (!written) return;

    void apply("text.set", { at: props.at, from: props.piece.text, text, place: written.at });
  }

  return (
    <div>
      <TextArea
        name="piece"
        aria-label={`Text “${props.piece.text}”`}
        rows={1}
        value={props.piece.text}
        disabled={!place()}
        onChange={(event) => change(event.currentTarget.value)}
      />

      <Show when={!props.piece.own && places().length === 1}>
        <p class="mt-1 break-all text-muted" style={{ "font-size": "11px" }}>
          Written in {places()[0]!.at}
        </p>
      </Show>

      <Show when={places().length > 1}>
        <label class="mt-1 block text-muted" style={{ "font-size": "11px" }}>
          Written in {places().length} places. Change it in
          <select
            name="place"
            class="mt-1 w-full rounded border border-line bg-raised px-2 py-1.5 text-ink"
            onChange={(event) => setPick({ element: props.at, place: event.currentTarget.value })}
          >
            <Show when={!place()}>
              <option value="" selected>
                Choose a place
              </option>
            </Show>
            <For each={places()}>
              {(one) => (
                <option value={one.at} selected={one.at === place()?.at}>
                  {nameOf(one)}
                </option>
              )}
            </For>
          </select>
        </label>
      </Show>
    </div>
  );
}

// The text of an element that holds more than text, one field a piece.
export function Pieces(props: { at: string }) {
  return (
    <Show when={pieces().length > 0}>
      <Field label="Element text">
        <div class="flex flex-col gap-2">
          <Index each={pieces()}>{(piece) => <Piece at={props.at} piece={piece()} />}</Index>
        </div>
      </Field>
    </Show>
  );
}
