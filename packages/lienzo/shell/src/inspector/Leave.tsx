import { createSignal, For, Show } from "solid-js";
import { AddFile, DraftAttached } from "../notes/Attached.tsx";
import { createDraft } from "../notes/draft.ts";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { addNote, begin, noted } from "../state/notes.ts";

// How many versions the agent writes, or "" for none to choose from.
export function Versions(props: {
  value: string;
  none: string;
  counts: number[];
  set: (count: string) => void;
}) {
  return (
    <select
      name="versions"
      aria-label="Versions"
      class="mt-2 w-full rounded border border-line bg-raised px-2 py-1.5"
      onChange={(event) => props.set(event.currentTarget.value)}
    >
      <option value="" selected={props.value === ""}>
        {props.none}
      </option>
      <For each={props.counts}>
        {(count) => (
          <option value={count} selected={props.value === `${count}`}>
            Write {count} {count === 1 ? "version" : "versions"} to compare
          </option>
        )}
      </For>
    </select>
  );
}

// Asks an agent to change the selected elements.
export function Leave() {
  const [versions, setVersions] = createSignal("");
  const isOne = () => noted().length === 1;

  const draft = createDraft(
    async (text, attached) => {
      const targets = noted();
      const wish = isOne() && versions() ? { versions: versions() } : {};
      const result = await addNote(targets, text, await attached, wish);
      if (result.ok) setVersions("");

      return result;
    },
    () => begin(noted()[0]?.frame),
  );

  return (
    <Field label="Note for an agent">
      <form {...draft.form}>
        <TextField
          name="note"
          aria-label="Note for an agent"
          placeholder="What should change here?"
          title="Enter leaves the note. Paste or drop an image or a file to add it."
          value={draft.text()}
          onInput={(event) => draft.setText(event.currentTarget.value)}
        />
        <DraftAttached draft={draft} />
        <Show when={!draft.isEmpty()}>
          <Show when={isOne()}>
            <Versions
              value={versions()}
              none="Change it in place"
              counts={[1, 2, 3]}
              set={setVersions}
            />
          </Show>
          <div class="mt-2 flex gap-2">
            <Button type="submit" disabled={draft.text().trim() === ""}>
              Leave note
            </Button>
            <AddFile draft={draft} />
          </div>
        </Show>
      </form>
    </Field>
  );
}
