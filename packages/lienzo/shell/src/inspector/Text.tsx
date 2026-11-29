import { Field } from "../parts/Field.tsx";
import { TextArea } from "../parts/TextField.tsx";
import { apply } from "../state/edits.ts";

export function Text(props: { at: string; text: string }) {
  return (
    <Field label="Element text">
      <TextArea
        name="text"
        rows={2}
        value={props.text}
        onChange={(event) => apply("text.set", { at: props.at, text: event.currentTarget.value })}
      />
    </Field>
  );
}
