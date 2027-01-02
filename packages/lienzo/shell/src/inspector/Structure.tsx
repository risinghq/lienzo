import { createSignal, For } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { apply, naming } from "../state/source/edits.ts";
import { addresses } from "../state/frames/selection.ts";
import { wrapSelected } from "../state/source/wrapping.ts";

const COMMON = ["div", "section", "p", "span", "a", "button", "ul", "li", "h2", "h3", "img"];

export function Structure(props: { at: string }) {
  const [tag, setTag] = createSignal("div");

  return (
    <Field label="Wrap or insert">
      <TextField
        mono
        name="tag"
        aria-label="New tag"
        list="lienzo-tags"
        value={tag()}
        onInput={(event) => setTag(event.currentTarget.value.trim())}
      />
      <datalist id="lienzo-tags">
        <For each={COMMON}>{(name) => <option value={name} />}</For>
      </datalist>

      <div class="mt-2 flex flex-wrap gap-2">
        <Button onClick={() => void apply("element.wrap", { ...naming(addresses()), tag: tag() })}>
          Wrap
        </Button>
        <Button onClick={() => void wrapSelected()}>Wrap in a layout</Button>
        <Button
          onClick={() =>
            void apply("element.insert", { at: props.at, tag: tag(), place: "inside" })
          }
        >
          Insert inside
        </Button>
        <Button
          onClick={() => void apply("element.insert", { at: props.at, tag: tag(), place: "after" })}
        >
          Insert after
        </Button>
      </div>
    </Field>
  );
}
