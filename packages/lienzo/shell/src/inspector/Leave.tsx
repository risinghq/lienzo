import { createSignal } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { addNote, noted } from "../state/notes.ts";

export function Leave() {
  const [text, setText] = createSignal("");

  async function leave(event: SubmitEvent) {
    event.preventDefault();
    if (text().trim() === "") return;

    const result = await addNote(noted(), text());
    if (result.ok) setText("");
  }

  return (
    <Field label="Note for an agent">
      <form onSubmit={(event) => void leave(event)}>
        <TextField
          name="note"
          aria-label="Note for an agent"
          placeholder="What should change here?"
          title="Enter leaves the note"
          value={text()}
          onInput={(event) => setText(event.currentTarget.value)}
        />
      </form>
    </Field>
  );
}
