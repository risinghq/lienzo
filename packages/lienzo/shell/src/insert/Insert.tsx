import { createResource, createSignal, For, Show } from "solid-js";
import type { InsertableData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { carryFrom } from "../canvas/carrying.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { TextField } from "../parts/TextField.tsx";
import { revision } from "../state/edits.ts";
import { insertBy, moving, type Item } from "../state/moving.ts";
import { setNotice } from "../state/notice.ts";
import { selected } from "../state/selection.ts";

// The text makes a new element show on the page before it has a style.
const ELEMENTS: Item[] = [
  { tag: "div", text: "Div" },
  { tag: "section", text: "Section" },
  { tag: "h2", text: "Heading" },
  { tag: "p", text: "Text" },
  { tag: "a", text: "Link" },
  { tag: "button", text: "Button" },
  { tag: "input" },
  { tag: "hr" },
];

async function listed(): Promise<InsertableData[]> {
  const result = await read("component.list", {});

  return result.ok ? (result.data as InsertableData[]) : [];
}

function place(item: Item) {
  const target = selected();
  if (target && target.at !== "") void insertBy(item, target.at);
  else setNotice("Select an element to put it after, or drag it onto a page.");
}

function Row(props: { item: Item; note?: string; missing?: string[] }) {
  const missing = () => props.missing ?? [];
  const isOff = () => missing().length > 0;

  function press(event: PointerEvent) {
    if (event.button !== 0 || isOff()) return;
    const row = event.currentTarget as HTMLElement;
    carryFrom(event, row, { item: props.item }, () => place(props.item));
  }

  return (
    <button
      type="button"
      class="block w-full touch-none rounded px-1.5 py-1 text-left hover:bg-line aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
      style={{ cursor: moving() ? (moving()?.landing ? "grabbing" : "no-drop") : undefined }}
      aria-disabled={isOff()}
      onPointerDown={press}
      // A pointer places the item when it comes up. A key has no pointer.
      onClick={(event) => event.detail === 0 && !isOff() && place(props.item)}
    >
      <span class="block truncate font-mono">{props.item.tag}</span>
      <Show when={props.note}>
        <span class="block truncate text-muted" style={{ "font-size": "11px" }} title={props.note}>
          {isOff() ? `Needs ${missing().join(", ")} from code` : props.note}
        </span>
      </Show>
    </button>
  );
}

export function Insert() {
  const [search, setSearch] = createSignal("");
  const [components] = createResource(revision, listed);

  const matches = (text: string) => text.toLowerCase().includes(search().trim().toLowerCase());
  const elements = () => ELEMENTS.filter(({ tag, text }) => matches(`${tag} ${text ?? ""}`));
  const found = () =>
    (components.latest ?? []).filter(({ name, file }) => matches(`${name} ${file}`));

  return (
    <div data-insert>
      <div class="border-b border-line p-3">
        <TextField
          type="search"
          name="insert"
          aria-label="Search elements and components"
          placeholder="Search"
          value={search()}
          onInput={(event) => setSearch(event.currentTarget.value)}
        />
        <p class="mt-2 text-muted">Drag onto a page, or click to put it after the selection.</p>
      </div>

      <Show when={found().length > 0}>
        <Field label="Components">
          <For each={found()}>
            {({ name, file, missing }) => (
              <Row item={{ tag: name, from: file }} note={file} missing={missing} />
            )}
          </For>
        </Field>
      </Show>
      <Show when={elements().length > 0}>
        <Field label="Elements">
          <For each={elements()}>{(item) => <Row item={item} />}</For>
        </Field>
      </Show>
      <Show when={!components.loading && found().length + elements().length === 0}>
        <Hint>Nothing matches “{search().trim()}”.</Hint>
      </Show>
    </div>
  );
}
