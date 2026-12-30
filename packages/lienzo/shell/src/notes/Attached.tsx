import { X } from "lucide";
import { Icon } from "../parts/Icon.tsx";
import { For, Show } from "solid-js";
import { calledOf, isFile } from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { urlOf as serverUrlOf } from "../server.ts";
import type { Draft } from "./draft.ts";

const urlOf = (name: string) =>
  serverUrlOf(`${isFile(name) ? "file" : "picture"}/${encodeURIComponent(name)}`);

const THUMBNAIL = "block size-12 rounded-md border border-line object-cover";
const CHIP =
  "flex max-w-full items-center gap-1.5 rounded-md bg-raised px-2 py-1 text-small hover:bg-line";

// Windows calls a CSV an Excel file, so extensions stand beside the types.
const ACCEPTED = "image/*,application/pdf,text/*,.csv,.json,.md";

// The images and files of a message that was sent.
export function Attached(props: { names: string[] }) {
  return (
    <Show when={props.names.length > 0}>
      <div class="mt-2 flex flex-wrap items-center gap-2" data-attached>
        <For each={props.names}>
          {(name, index) => (
            <Show
              when={isFile(name)}
              fallback={
                <a href={urlOf(name)} target="_blank" title="Open at full size">
                  <img class={THUMBNAIL} src={urlOf(name)} alt={`Image ${index() + 1}`} />
                </a>
              }
            >
              <a class={CHIP} href={urlOf(name)} target="_blank" title={`Open ${calledOf(name)}`}>
                <span class="truncate">{calledOf(name)}</span>
              </a>
            </Show>
          )}
        </For>
      </div>
    </Show>
  );
}

function DraftImage(props: { name: string }) {
  return (
    <>
      <img class={THUMBNAIL} src={urlOf(props.name)} alt="" />
      <span
        aria-hidden="true"
        class="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-ink text-panel"
      >
        <Icon icon={X} size={10} stroke-width={2.5} />
      </span>
    </>
  );
}

function DraftFile(props: { name: string }) {
  return (
    <span class={CHIP}>
      <span class="truncate">{calledOf(props.name)}</span>
      <Icon icon={X} size={12} aria-hidden="true" class="shrink-0 text-muted" />
    </span>
  );
}

// The images and files of a draft, each a button that takes it out.
export function DraftAttached(props: { draft: Draft }) {
  const removal = (name: string, index: number) =>
    `Remove ${isFile(name) ? calledOf(name) : `image ${index + 1}`}`;

  function remove(button: HTMLButtonElement, name: string) {
    // The button goes away with what it shows, and the focus would go with it.
    button.form?.querySelector<HTMLElement>("input:not([type=file])")?.focus();
    props.draft.remove(name);
  }

  return (
    <>
      <Show when={props.draft.attached().length > 0}>
        <div class="mt-2 flex flex-wrap items-center gap-2" data-draft-attached>
          <For each={props.draft.attached()}>
            {(name, index) => (
              <button
                type="button"
                class="relative max-w-full"
                aria-label={removal(name, index())}
                title={removal(name, index())}
                onClick={(event) => remove(event.currentTarget, name)}
              >
                <Show when={isFile(name)} fallback={<DraftImage name={name} />}>
                  <DraftFile name={name} />
                </Show>
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={!props.draft.isEmpty()}>
        <p aria-live="polite" class="text-muted">
          {props.draft.isAdding() ? "Adding the file…" : ""}
        </p>
      </Show>
    </>
  );
}

export function AddFile(props: { draft: Draft }) {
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
        name="files"
        aria-label="Files"
        accept={ACCEPTED}
        multiple
        hidden
        onChange={add}
      />
      <Button
        title="An image, a PDF or text such as a CSV. You can also paste or drop one."
        onClick={() => input.click()}
      >
        Add file
      </Button>
    </>
  );
}
