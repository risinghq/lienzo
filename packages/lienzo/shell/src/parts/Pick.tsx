import { For, Show } from "solid-js";

// One of a few keywords. A value outside them, which the page has all the
// same, is listed too.
export function Pick(props: {
  name: string;
  label: string;
  choices: string[];
  value: string;
  isMixed: boolean;
  set: (value: string) => void;
}) {
  const choices = () => [...new Set([...props.choices, props.value])].filter(Boolean);

  return (
    <select
      name={props.name}
      aria-label={props.label}
      class="select h-7 min-w-0 flex-1 py-0"
      onChange={(event) => props.set(event.currentTarget.value)}
    >
      <Show when={props.isMixed}>
        <option value="" disabled selected>
          Mixed
        </option>
      </Show>
      <For each={choices()}>
        {(choice) => (
          <option value={choice} selected={choice === props.value}>
            {choice}
          </option>
        )}
      </For>
    </select>
  );
}
