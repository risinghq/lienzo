import { X } from "lucide";
import { Icon } from "../parts/Icon.tsx";
import { For } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { addClass, removeClass } from "../state/source/classes.ts";
import { info } from "../state/link/project.ts";
import { selection } from "../state/frames/selection.ts";

type Edit = (name: string) => void;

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
              <Icon icon={X} size={11} aria-hidden="true" />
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

// The classes the selected elements have in common, which change in all of them.
export function Classes(props: { shared: string[] }) {
  return (
    <Field label={selection().length > 1 ? "Classes they share" : "Classes"}>
      <Chips classes={props.shared} remove={(name) => void removeClass(name)} />
      <AddClass
        set={(name) => void addClass(name)}
        example={info()?.tailwind ? "md:p-8" : "card"}
      />
    </Field>
  );
}
