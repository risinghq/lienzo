import { createMemo, createSignal, For, Show } from "solid-js";
import type { PartUse } from "../../../src/protocol.ts";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { refreshUses, chosenUses, drawnPlace, showOnCanvas } from "../state/source/design.ts";

const placesIn = (count: number, files: number) =>
  `${count} ${count === 1 ? "place" : "places"} in ${files} ${files === 1 ? "file" : "files"}`;

const nameOf = ({ within, at }: PartUse) => (at ? `<${within}>` : within);

// One place. An element goes to where an open page draws it, and a CSS rule is
// only named.
function Use(props: { use: PartUse; close: () => void }) {
  const [isMissing, setIsMissing] = createSignal(false);

  async function go(at: string) {
    const place = await drawnPlace(at);
    if (!place) return void setIsMissing(true);

    // The dialog gives the focus back first, as a selection can move it.
    props.close();
    showOnCanvas(place);
  }

  const Line = () => (
    <>
      <span class="min-w-0 flex-1 truncate font-mono">{nameOf(props.use)}</span>
      <span class="shrink-0 text-muted tabular-nums">
        {isMissing() ? "Not on an open page" : `line ${props.use.line}`}
      </span>
    </>
  );

  return (
    <Show
      when={props.use.at}
      fallback={
        <div class="flex gap-3 px-2 py-1">
          <Line />
        </div>
      }
    >
      {(at) => (
        <button
          type="button"
          class="flex w-full gap-3 rounded px-2 py-1 text-left hover:bg-raised"
          title="Show it on the canvas"
          onClick={() => void go(at())}
        >
          <Line />
        </button>
      )}
    </Show>
  );
}

// Every place that uses the chosen part, under its file.
export function Uses(props: { close: () => void }) {
  const files = createMemo(() => [...Map.groupBy(chosenUses()?.items ?? [], ({ file }) => file)]);

  return (
    <Show
      when={chosenUses()}
      fallback={
        <p class="flex items-center gap-2 px-4 py-3 text-muted">
          <Spinner /> Looking for its uses
        </p>
      }
    >
      {(known) => (
        <Show
          when={!known().problem}
          fallback={<Problem what="Its uses" why={known().problem ?? ""} retry={refreshUses} />}
        >
          <Show
            when={files().length > 0}
            fallback={<Hint class="px-4">Nothing in the source uses it.</Hint>}
          >
            <p class="px-4 pt-3 text-muted">
              Used in {placesIn(known().items.length, files().length)}
            </p>
            <For each={files()} keyed={([file]) => file}>
              {(entry) => (
                <section class="px-2 pt-3 text-small">
                  <h3 class="px-2 pb-0.5 break-all text-muted">{entry()[0]}</h3>
                  <For each={entry()[1]}>{(use) => <Use use={use} close={props.close} />}</For>
                </section>
              )}
            </For>
          </Show>
        </Show>
      )}
    </Show>
  );
}
