import { For } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { Icon } from "./Icon.ts";

export type Choice = { value: string; label: string; icon: Icon };

// A few values side by side, each a picture of what it does.
export function Choices(props: {
  label: string;
  choices: Choice[];
  value: string;
  // What pressing the chosen one again goes back to. Without it one is always
  // chosen.
  rest?: string;
  set: (value: string) => void;
}) {
  const next = (value: string) => (value === props.value ? (props.rest ?? value) : value);

  return (
    <div role="group" aria-label={props.label} class="flex flex-1 rounded-md bg-raised p-0.5">
      <For each={props.choices}>
        {(choice) => (
          <button
            type="button"
            class="grid h-6 flex-1 place-items-center rounded text-muted hover:text-ink aria-pressed:bg-panel aria-pressed:text-accent-ink aria-pressed:shadow-sm"
            aria-label={choice.label}
            aria-pressed={props.value === choice.value}
            title={choice.label}
            onClick={() => props.set(next(choice.value))}
          >
            <Dynamic component={choice.icon} size={14} stroke-width={1.75} />
          </button>
        )}
      </For>
    </div>
  );
}
