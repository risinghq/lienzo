import { onSettled } from "solid-js";
import type { JSX } from "@solidjs/web";
import { AddFile, DraftAttached } from "../notes/Attached.tsx";
import type { Draft } from "../notes/draft.ts";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";

// The form for a note on what the user just pointed at, ready to type in.
// `where` says what that is.
export function Ask(props: {
  label: string;
  name: string;
  question: string;
  where: string;
  draft: Draft;
  cancel: () => void;
  children?: JSX.Element;
}) {
  let form!: HTMLFormElement;

  onSettled(() => form.querySelector("input")?.focus());

  return (
    <Field label={props.label}>
      <form
        ref={form}
        data-ask={props.name}
        {...props.draft.form}
        onKeyDown={(event) => event.key === "Escape" && props.cancel()}
      >
        <TextField
          {...props.draft.field}
          name={props.name}
          aria-label={props.question}
          placeholder={props.question}
          title="Enter leaves the note. Paste or drop an image or a file to add it."
          value={props.draft.text()}
          onInput={(event) => props.draft.setText(event.currentTarget.value)}
        />
        <DraftAttached draft={props.draft} />
        <p class="mt-1.5 text-small break-words text-muted">{props.where}</p>
        {props.children}
        <div class="mt-2 flex gap-2">
          <Button main type="submit" busy={props.draft.isSending() && "Sending"}>
            Leave note
          </Button>
          <AddFile draft={props.draft} />
          <Button onClick={() => props.cancel()}>Cancel</Button>
        </div>
      </form>
    </Field>
  );
}
