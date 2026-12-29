import Component from "lucide-solid/icons/component";
import MessageSquarePlus from "lucide-solid/icons/message-square-plus";
import { createResource, createSignal, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { InsertableData } from "../../../src/protocol.ts";
import { read } from "../api.ts";
import { carryFrom } from "../canvas/carrying.ts";
import { iconOf } from "../layers/kinds.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { TextField } from "../parts/TextField.tsx";
import { revision } from "../state/edits.ts";
import { listed } from "../state/listed.ts";
import { moving, putBy, type Item } from "../state/moving.ts";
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

const readComponents = () => listed<InsertableData>(read("component.list", {}));

type New = { item: Item } | { wish: true };

function place(cargo: New) {
  const target = selected();
  if (target && target.at !== "") void putBy(cargo, target);
  else setNotice("Select an element to put it after, or drag it onto a page.");
}

function Row(props: { cargo: New; note?: string; missing?: string[] }) {
  const missing = () => props.missing ?? [];
  const isOff = () => missing().length > 0;
  const icon = () => {
    if (!("item" in props.cargo)) return MessageSquarePlus;

    return props.cargo.item.from ? Component : iconOf(props.cargo.item.tag);
  };

  function press(event: PointerEvent) {
    if (event.button !== 0 || isOff()) return;
    const row = event.currentTarget as HTMLElement;
    carryFrom(event, row, props.cargo, () => place(props.cargo));
  }

  return (
    <button
      type="button"
      class="-mx-1.5 flex w-[calc(100%+12px)] touch-none items-center gap-2.5 rounded-md px-1.5 py-1 text-left hover:bg-raised aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
      style={{ cursor: moving() ? (moving()?.landing ? "grabbing" : "no-drop") : undefined }}
      aria-disabled={isOff()}
      onPointerDown={press}
      // A pointer places the item when it comes up. A key has no pointer.
      onClick={(event) => event.detail === 0 && !isOff() && place(props.cargo)}
    >
      <span class="grid size-7 shrink-0 place-items-center rounded-md border border-line text-muted">
        <Dynamic component={icon()} size={15} stroke-width={1.75} />
      </span>

      <span class="min-w-0 flex-1">
        <Show
          when={"item" in props.cargo && props.cargo.item}
          fallback={<span class="block">Ask an agent</span>}
        >
          {(item) => <span class="block truncate font-mono text-small">{item().tag}</span>}
        </Show>
        <Show when={props.note}>
          <span class="block truncate text-small text-muted" title={props.note}>
            {isOff() ? `Needs ${missing().join(", ")} from code` : props.note}
          </span>
        </Show>
      </span>
    </button>
  );
}

export function Insert() {
  const [search, setSearch] = createSignal("");
  const [components, { refetch }] = createResource(revision, readComponents);

  const matches = (text: string) => text.toLowerCase().includes(search().trim().toLowerCase());
  const elements = () => ELEMENTS.filter(({ tag, text }) => matches(`${tag} ${text ?? ""}`));
  const found = () =>
    (components.latest?.items ?? []).filter(({ name, file }) => matches(`${name} ${file}`));

  return (
    <div data-insert>
      <div class="border-b border-line px-3 pb-3">
        <TextField
          type="search"
          name="insert"
          aria-label="Search elements and components"
          placeholder="Search"
          value={search()}
          onInput={(event) => setSearch(event.currentTarget.value)}
        />
        <p class="mt-2 text-small text-muted">
          Drag onto a page, or click to put it after the selection.
        </p>
      </div>

      <Field label="Something new">
        <Row cargo={{ wish: true }} note="Say what goes there" />
      </Field>
      <Show when={components.latest?.problem}>
        {(why) => <Problem what="The components" why={why()} retry={() => void refetch()} />}
      </Show>
      <Show when={found().length > 0}>
        <Field label="Components">
          <For each={found()}>
            {({ name, file, missing }) => (
              <Row cargo={{ item: { tag: name, from: file } }} note={file} missing={missing} />
            )}
          </For>
        </Field>
      </Show>
      <Show when={elements().length > 0}>
        <Field label="Elements">
          <For each={elements()}>{(item) => <Row cargo={{ item }} />}</For>
        </Field>
      </Show>
      <Show when={!components.loading && found().length + elements().length === 0}>
        <Hint>Nothing matches “{search().trim()}”.</Hint>
      </Show>
    </div>
  );
}
