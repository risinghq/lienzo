import { createResource, createSignal, For, onCleanup, Show } from "solid-js";
import { FORCED_STATES, type ForcedState } from "../../../src/bridge/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { pageChanges } from "../state/layers.ts";
import { ask } from "../state/bridge.ts";
import type { Target } from "../state/selection.ts";

const VISIBLE_ANIMATIONS = 8;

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
    <div class="flex flex-wrap gap-1.5">
      <For each={FORCED_STATES}>
        {(state) => (
          <Button
            class="px-2 font-mono text-small aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
            aria-pressed={states().includes(state)}
            onClick={() => void toggle(state)}
          >
            :{state}
          </Button>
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
  const [expanded, setExpanded] = createSignal(false);
  const shown = () => (expanded() ? list.latest : list.latest?.slice(0, VISIBLE_ANIMATIONS));
  const hidden = () =>
    expanded() ? 0 : Math.max(0, (list.latest?.length ?? 0) - VISIBLE_ANIMATIONS);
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
    <Show when={(list.latest ?? []).length > 0}>
      <div class="mt-3 flex items-center justify-between">
        <span class="text-muted">Animations: {list.latest?.length}</span>
        <Button onClick={() => void toggle()}>{paused() ? "Resume" : "Pause"}</Button>
      </div>

      <For each={shown()}>
        {(animation) => (
          <label class="mt-2 block">
            <span class="flex justify-between font-mono text-small">
              <span class="truncate">{animation.name}</span>
              <span class="text-muted">{Math.round(animation.time)} ms</span>
            </span>
            <input
              type="range"
              class="w-full accent-accent"
              min={0}
              max={Math.max(animation.duration, animation.time)}
              value={animation.time}
              onInput={(event) => void scrub(animation.index, Number(event.currentTarget.value))}
            />
          </label>
        )}
      </For>

      <Show when={hidden() > 0}>
        <Button class="mt-2" onClick={() => setExpanded(true)}>
          Show {hidden()} more
        </Button>
      </Show>
    </Show>
  );
}

export function State(props: { target: Target }) {
  return (
    <Field label="State">
      <Show when={`${props.target.at}#${props.target.index}`} keyed>
        {(_element) => <Pseudo target={props.target} />}
      </Show>
      <Animations frame={props.target.frame} />
    </Field>
  );
}
