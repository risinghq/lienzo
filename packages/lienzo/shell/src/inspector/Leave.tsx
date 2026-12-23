import { createSignal, For, Show } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { addNote, noted } from "../state/notes.ts";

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
  const [text, setText] = createSignal("");
  const [versions, setVersions] = createSignal("");
  const isOne = () => noted().length === 1;

  async function leave(event: SubmitEvent) {
    event.preventDefault();
    if (text().trim() === "") return;

    const wish = isOne() && versions() ? { versions: versions() } : {};
    const result = await addNote(noted(), text(), wish);
    if (!result.ok) return;

    setText("");
    setVersions("");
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
        <Show when={text().trim() !== ""}>
          <Show when={isOne()}>
            <Versions
              value={versions()}
              none="Change it in place"
              counts={[1, 2, 3]}
              set={setVersions}
            />
          </Show>
          <Button type="submit" class="mt-2">
            Leave note
          </Button>
        </Show>
      </form>
    </Field>
  );
}
