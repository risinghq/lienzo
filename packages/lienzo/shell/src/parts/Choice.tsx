import { For } from "solid-js";

type Option = { label: string; isOn: boolean; choose: () => void };

// A few answers to one question, of which one holds.
export function Choice(props: { label: string; title: string; options: Option[] }) {
  return (
    <div
      role="radiogroup"
      aria-label={props.label}
      title={props.title}
      class="flex rounded-md bg-raised p-0.5"
    >
      <For each={props.options} keyed={false}>
        {(option) => (
          <button
            type="button"
            role="radio"
            aria-checked={option().isOn ? "true" : "false"}
            class="min-h-6 flex-1 rounded px-1.5 py-0.5 text-small text-muted hover:text-ink aria-checked:bg-panel aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-sm"
            onClick={() => option().choose()}
          >
            {option().label}
          </button>
        )}
      </For>
    </div>
  );
}
