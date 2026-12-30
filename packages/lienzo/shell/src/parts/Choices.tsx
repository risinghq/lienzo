import { For } from "solid-js";
import { Icon, type IconNode } from "./Icon.tsx";
import { TipButton } from "./Tooltip.tsx";

export type Choice = { value: string; label: string; icon: IconNode };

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
          <TipButton
            class="grid h-6 flex-1 place-items-center rounded text-muted hover:text-ink aria-pressed:bg-panel aria-pressed:text-accent-ink aria-pressed:shadow-sm"
            aria-label={choice.label}
            aria-pressed={props.value === choice.value ? "true" : "false"}
            tip={{ text: choice.label, isName: true }}
            onClick={() => props.set(next(choice.value))}
          >
            <Icon icon={choice.icon} size={14} />
          </TipButton>
        )}
      </For>
    </div>
  );
}
