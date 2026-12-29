import { For } from "solid-js";
import { apply } from "../state/edits.ts";
import type { Scale } from "./scales.ts";

// The steps of a scale in a row. The one the element has is pressed, and
// pressing it again takes it away.
export function Steps(props: { at: string; scale: Scale; classes: string[] }) {
  return (
    <div role="group" aria-label={`${props.scale.label} steps`} class="mt-1.5 flex">
      <For each={props.scale.steps}>
        {(step) => {
          const name = `${props.scale.prefix}-${step}`;
          const active = () => props.classes.includes(name);

          return (
            <button
              type="button"
              class="h-6 min-w-0 flex-auto rounded-md px-1 text-small text-muted tabular-nums hover:bg-raised hover:text-ink aria-pressed:bg-accent/15 aria-pressed:font-medium aria-pressed:text-accent-ink"
              aria-pressed={active()}
              title={name}
              onClick={() =>
                void apply(active() ? "class.remove" : "class.set", { at: props.at, class: name })
              }
            >
              {step}
            </button>
          );
        }}
      </For>
    </div>
  );
}
