import { createResource, createSignal, For, onCleanup, Show } from "solid-js";
import { FORCED_STATES, type ForcedState } from "../../../src/bridge/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { pageChanges } from "../state/layers.ts";
import { ask } from "../state/pages.ts";
import type { Target } from "../state/selection.ts";

const BUTTON = "rounded border border-line px-2 py-1 hover:border-muted";

function Pseudo(props: { target: Target }) {
  const [states, setStates] = createSignal<ForcedState[]>([]);
  const frame = props.target.frame;

  onCleanup(() => void ask(frame, "pseudo", { ref: null, states: [] }).catch(() => null));

  async function toggle(state: ForcedState) {
    const next = states().includes(state)
      ? states().filter((one) => one !== state)
      : [...states(), state];

    await ask(props.target.frame, "pseudo", { ref: props.target, states: next });
    setStates(next);
  }

  return (
    <div class="flex flex-wrap gap-2">
      <For each={FORCED_STATES}>
        {(state) => (
          <button
            class={BUTTON}
            classList={{ "border-accent": states().includes(state) }}
            aria-pressed={states().includes(state)}
            onClick={() => void toggle(state)}
          >
            :{state}
          </button>
        )}
      </For>
    </div>
  );
}

function Animations(props: { frame: string }) {
  const [list, { refetch }] = createResource(
    () => ({ frame: props.frame, page: pageChanges() }),
    ({ frame }) => ask(frame, "animations", {}).catch(() => []),
  );
  const paused = () => (list.latest ?? []).every((animation) => animation.paused);

  async function scrub(index: number, time: number) {
    await ask(props.frame, "scrub", { index, time });
    void refetch();
  }

  async function toggle() {
    await ask(props.frame, "playback", { paused: !paused() });
    void refetch();
  }

  return (
    <Show
      when={(list.latest ?? []).length > 0}
      fallback={<p class="mt-3 text-muted">Ninguna animación corre en este marco.</p>}
    >
      <div class="mt-3 flex items-center justify-between">
        <span class="text-muted">{list.latest?.length} animaciones</span>
        <button class={BUTTON} onClick={() => void toggle()}>
          {paused() ? "Reanudar" : "Pausar"}
        </button>
      </div>

      <For each={list.latest}>
        {(animation) => (
          <label class="mt-2 block">
            <span class="flex justify-between font-mono" style={{ "font-size": "11px" }}>
              <span class="truncate">{animation.name}</span>
              <span class="text-muted">{Math.round(animation.time)} ms</span>
            </span>
            <input
              type="range"
              class="w-full"
              min={0}
              max={Math.max(animation.duration, animation.time)}
              value={animation.time}
              onInput={(event) => void scrub(animation.index, Number(event.currentTarget.value))}
            />
          </label>
        )}
      </For>
    </Show>
  );
}

export function State(props: { target: Target }) {
  return (
    <Field label="Estado y animación">
      <Show when={`${props.target.at}#${props.target.index}`} keyed>
        {(_element) => <Pseudo target={props.target} />}
      </Show>
      <Animations frame={props.target.frame} />
    </Field>
  );
}
