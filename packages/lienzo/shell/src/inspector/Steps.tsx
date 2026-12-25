import { For } from "solid-js";
import { apply } from "../state/edits.ts";
import type { Scale } from "./scales.ts";

// The steps of a scale in a row. The one the element has is pressed, and
// pressing it again takes it away.
export function Steps(props: { at: string; scale: Scale; classes: string[] }) {
  return (
    <div
      role="group"
      aria-label={`${props.scale.label} steps`}
      class="mt-1.5 flex rounded-md bg-raised p-0.5"
    >
      <For each={props.scale.steps}>
        {(step) => {
          const name = `${props.scale.prefix}-${step}`;
          const active = () => props.classes.includes(name);

          return (
            <button
              type="button"
              class="h-6 min-w-0 flex-auto rounded px-1 font-mono text-tag text-muted hover:text-ink aria-pressed:bg-accent aria-pressed:text-on-accent"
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
