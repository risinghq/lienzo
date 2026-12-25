import X from "lucide-solid/icons/x";
import { For } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { apply } from "../state/edits.ts";
import { info } from "../state/project.ts";

type Edit = (name: string) => void;

export const classesIn = (list: string) => list.split(/\s+/).filter(Boolean);

function Chips(props: { classes: string[]; remove: Edit }) {
  return (
    <div class="mb-2 flex flex-wrap gap-1">
      <For each={props.classes}>
        {(name) => (
          <span class="flex h-6 min-w-0 items-center rounded-md bg-raised pl-1.5 font-mono text-small">
            <span class="truncate">{name}</span>

            <button
              type="button"
              class="grid h-6 w-5 shrink-0 place-items-center text-muted hover:text-ink"
              aria-label={`Remove ${name}`}
              title={`Remove ${name}`}
              onClick={() => props.remove(name)}
            >
              <X size={11} aria-hidden="true" />
            </button>
          </span>
        )}
      </For>
    </div>
  );
}

function AddClass(props: { set: Edit; example: string }) {
  let input!: HTMLInputElement;

  function submit(event: SubmitEvent) {
    event.preventDefault();

    const name = input.value.trim();
    if (!name) return;

    input.value = "";
    props.set(name);
  }

  return (
    <form onSubmit={submit}>
      <TextField
        ref={input}
        mono
        name="class"
        aria-label="Add a class"
        placeholder={`Add a class, for example ${props.example}`}
        class="text-small"
      />
    </form>
  );
}

export function Classes(props: { at: string; list: string }) {
  const set: Edit = (name) => void apply("class.set", { at: props.at, class: name });
  const remove: Edit = (name) => void apply("class.remove", { at: props.at, class: name });

  return (
    <Field label="Classes">
      <Chips classes={classesIn(props.list)} remove={remove} />
      <AddClass set={set} example={info()?.tailwind ? "md:p-8" : "card"} />
    </Field>
  );
}
