import { Field } from "../parts/Field.tsx";
import { TextArea } from "../parts/TextField.tsx";
import { apply } from "../state/source/edits.ts";

export function Text(props: { at: string; text: string }) {
  return (
    <Field label="Element text">
      <TextArea
        name="text"
        class="field-sizing-content"
        value={props.text}
        onChange={(event) => apply("text.set", { at: props.at, text: event.currentTarget.value })}
      />
    </Field>
  );
}
