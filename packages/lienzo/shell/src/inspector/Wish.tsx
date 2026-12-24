import { createSignal, onMount } from "solid-js";
import { parseLocation } from "../../../src/source/location.ts";
import { AddImage, DraftImages } from "../notes/Attached.tsx";
import { createDraft } from "../notes/draft.ts";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { addNote } from "../state/notes.ts";
import { setGap, type Gap } from "../state/selection.ts";
import { Versions } from "./Leave.tsx";

const WHERE = { before: "Before", after: "After", inside: "Inside" };

// Asks an agent to write something new where the user pointed.
export function Wish(props: { gap: Gap }) {
  const [versions, setVersions] = createSignal("");
  let form!: HTMLFormElement;

  onMount(() => form.querySelector("input")?.focus());

  const draft = createDraft(async (text, images) => {
    const { target, place } = props.gap;
    const wish = { place, ...(versions() && { versions: versions() }) };
    const result = await addNote([target], text, await images, wish);
    if (result.ok) setGap(undefined);

    return result;
  });

  return (
    <Field label="Something new, by an agent">
      <form
        ref={form}
        data-wish
        {...draft.form}
        onKeyDown={(event) => event.key === "Escape" && setGap(undefined)}
      >
        <TextField
          name="wish"
          aria-label="What should go here?"
          placeholder="What should go here?"
          title="Enter leaves the note. Paste or drop an image to add it."
          value={draft.text()}
          onInput={(event) => draft.setText(event.currentTarget.value)}
        />
        <DraftImages draft={draft} />
        <p class="mt-1 break-words text-muted" style={{ "font-size": "11px" }}>
          {WHERE[props.gap.place]} the outlined element, in{" "}
          {parseLocation(props.gap.target.at).file}
        </p>
        <Versions value={versions()} none="Write it once" counts={[2, 3]} set={setVersions} />
        <div class="mt-2 flex gap-2">
          <Button type="submit" disabled={draft.text().trim() === ""}>
            Leave note
          </Button>
          <AddImage draft={draft} />
          <Button onClick={() => setGap(undefined)}>Cancel</Button>
        </div>
      </form>
    </Field>
  );
}
