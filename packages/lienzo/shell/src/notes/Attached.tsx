import { For, Show } from "solid-js";
import { API } from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import type { Draft } from "./draft.ts";

const urlOf = (name: string) => `${API}picture/${name}`;

const THUMBNAIL = "block size-12 rounded border border-line object-cover";

// The images of a message that was sent.
export function Attached(props: { images: string[] }) {
  return (
    <div class="mt-2 flex flex-wrap gap-2" data-attached>
      <For each={props.images}>
        {(name, index) => (
          <a href={urlOf(name)} target="_blank" title="Open at full size">
            <img class={THUMBNAIL} src={urlOf(name)} alt={`Image ${index() + 1}`} />
          </a>
        )}
      </For>
    </div>
  );
}

// The images of a draft, each a button that takes it out.
export function DraftImages(props: { draft: Draft }) {
  function remove(button: HTMLButtonElement, name: string) {
    // The button goes away with its image, and the focus would go with it.
    button.form?.querySelector<HTMLElement>("input:not([type=file])")?.focus();
    props.draft.remove(name);
  }

  return (
    <>
      <Show when={props.draft.images().length > 0}>
        <div class="mt-2 flex flex-wrap gap-2" data-draft-images>
          <For each={props.draft.images()}>
            {(name, index) => (
              <button
                type="button"
                class="relative"
                aria-label={`Remove image ${index() + 1}`}
                title="Remove"
                onClick={(event) => remove(event.currentTarget, name)}
              >
                <img class={THUMBNAIL} src={urlOf(name)} alt="" />
                <span
                  aria-hidden="true"
                  class="absolute top-0 right-0 rounded-bl bg-raised px-1 leading-4"
                >
                  ×
                </span>
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={!props.draft.isEmpty()}>
        <p aria-live="polite" class="text-muted">
          {props.draft.isAdding() ? "Adding the image…" : ""}
        </p>
      </Show>
    </>
  );
}

export function AddImage(props: { draft: Draft }) {
  let input!: HTMLInputElement;

  function add() {
    props.draft.add([...(input.files ?? [])]);
    // Emptied, so that a file can be chosen again after it is removed.
    input.value = "";
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        name="images"
        aria-label="Images"
        accept="image/*"
        multiple
        hidden
        onChange={add}
      />
      <Button title="You can also paste or drop one" onClick={() => input.click()}>
        Add image
      </Button>
    </>
  );
}
