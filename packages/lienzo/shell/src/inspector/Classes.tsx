import { For, Show } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { apply } from "../state/edits.ts";
import { info } from "../state/project.ts";
import { scales, type Scale } from "./scales.ts";

type Edit = (name: string) => void;

function Steps(props: { scale: Scale; classes: string[]; set: Edit; remove: Edit }) {
  return (
    <div class="flex flex-wrap gap-1">
      <For each={props.scale.steps}>
        {(step) => {
          const name = `${props.scale.prefix}-${step}`;
          const active = () => props.classes.includes(name);

          return (
            <button
              class="min-w-7 rounded border px-1.5 py-1 font-mono"
              classList={{
                "border-accent bg-accent text-on-accent": active(),
                "border-line hover:border-muted": !active(),
              }}
              style={{ "font-size": "11px" }}
              aria-pressed={active()}
              title={name}
              onClick={() => (active() ? props.remove(name) : props.set(name))}
            >
              {step}
            </button>
          );
        }}
      </For>
    </div>
  );
}

function Chips(props: { classes: string[]; remove: Edit }) {
  return (
    <div class="mb-2 flex flex-wrap gap-1">
      <For each={props.classes}>
        {(name) => (
          <span
            class="flex items-center gap-1 rounded bg-line/70 py-0.5 pr-1 pl-1.5 font-mono"
            style={{ "font-size": "11px" }}
          >
            {name}

            <button
              class="text-muted hover:text-ink"
              title={`Quitar ${name}`}
              onClick={() => props.remove(name)}
            >
              ×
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
      <input
        ref={input}
        name="class"
        placeholder={`Añadir clase, por ejemplo ${props.example}`}
        autocomplete="off"
        spellcheck={false}
        class="w-full rounded border border-line bg-raised px-2 py-1.5 font-mono outline-none focus:border-accent"
        style={{ "font-size": "12px" }}
      />
    </form>
  );
}

// The class list of the element at `at`: a row of steps for each scale, then
// every class as a chip and a field to add one.
export function Classes(props: { at: string; list: string }) {
  const classes = () => props.list.split(/\s+/).filter(Boolean);

  const set: Edit = (name) => void apply("class.set", { at: props.at, class: name });
  const remove: Edit = (name) => void apply("class.remove", { at: props.at, class: name });

  return (
    <>
      {/* The scales are Tailwind's. Another project's classes follow no scale. */}
      <Show when={info()?.tailwind}>
        <For each={scales}>
          {(scale) => (
            <Field label={scale.label}>
              <Steps scale={scale} classes={classes()} set={set} remove={remove} />
            </Field>
          )}
        </For>
      </Show>

      <Field label="Clases">
        <Chips classes={classes()} remove={remove} />
        <AddClass set={set} example={info()?.tailwind ? "md:p-8" : "card"} />
      </Field>
    </>
  );
}
