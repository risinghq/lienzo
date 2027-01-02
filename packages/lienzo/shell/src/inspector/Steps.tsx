import { For } from "solid-js";
import { addStep, classInEffect, removeStep } from "../state/source/classes.ts";
import type { Scale } from "./scales.ts";

// The steps of a scale in a row. The one in effect is pressed, and pressing it
// again takes its class away.
export function Steps(props: { scale: Scale }) {
  const nameOf = (step: string) => `${props.scale.prefix}-${step}`;
  const current = () => classInEffect(props.scale.steps.map(nameOf));

  function press(name: string) {
    const held = current();
    const { property } = props.scale;
    void (held?.name === name ? removeStep(held.stated, property) : addStep(name, property));
  }

  return (
    <div role="group" aria-label={`${props.scale.label} steps`} class="mt-1.5 flex">
      <For each={props.scale.steps}>
        {(step) => {
          const name = nameOf(step);
          const isCurrent = () => current()?.name === name;

          return (
            <button
              type="button"
              class="h-6 min-w-0 flex-auto rounded-md px-1 text-small text-muted tabular-nums hover:bg-raised hover:text-ink aria-pressed:bg-accent/15 aria-pressed:font-medium aria-pressed:text-accent-ink"
              aria-pressed={isCurrent() ? "true" : "false"}
              title={isCurrent() ? current()!.stated : name}
              onClick={() => press(name)}
            >
              {step}
            </button>
          );
        }}
      </For>
    </div>
  );
}
