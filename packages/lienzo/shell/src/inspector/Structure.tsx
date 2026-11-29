import { createSignal, For } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { apply } from "../state/edits.ts";

// Offered in the field; any tag the page draws is accepted.
const COMMON = ["div", "section", "p", "span", "a", "button", "ul", "li", "h2", "h3", "img"];

// Wraps the element in a new tag, or adds an empty one inside it or after it.
// The new element is selected, so its text and classes are edited next.
export function Structure(props: { at: string }) {
  const [tag, setTag] = createSignal("div");
  const button = "rounded border border-line px-2 py-1 hover:border-muted";

  return (
    <Field label="Etiqueta nueva">
      <input
        name="tag"
        list="lienzo-tags"
        class="w-full rounded border border-line bg-raised px-2 py-1.5 font-mono outline-none focus:border-accent"
        value={tag()}
        onInput={(event) => setTag(event.currentTarget.value.trim())}
      />
      <datalist id="lienzo-tags">
        <For each={COMMON}>{(name) => <option value={name} />}</For>
      </datalist>

      <div class="mt-2 flex flex-wrap gap-2">
        <button
          class={button}
          onClick={() => void apply("element.wrap", { at: props.at, tag: tag() })}
        >
          Envolver
        </button>
        <button
          class={button}
          onClick={() =>
            void apply("element.insert", { at: props.at, tag: tag(), place: "inside" })
          }
        >
          Insertar dentro
        </button>
        <button
          class={button}
          onClick={() => void apply("element.insert", { at: props.at, tag: tag(), place: "after" })}
        >
          Insertar después
        </button>
      </div>
    </Field>
  );
}
