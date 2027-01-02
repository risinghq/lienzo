import { createSignal, For, refresh, Show } from "solid-js";
import type { InsertableData, InstalledData } from "../../../src/protocol.ts";
import { familyOf } from "../../../src/source/family.ts";
import { read } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { TextField } from "../parts/TextField.tsx";
import { createAnswer } from "../state/lib/answer.ts";
import { revision } from "../state/source/edits.ts";
import { listImages } from "../state/source/images.ts";
import { listed } from "../state/lib/listed.ts";
import type { Item } from "../state/gestures/moving.ts";
import { needsFromCode } from "./needs.ts";
import { Package } from "./Package.tsx";
import { Pictures } from "./Pictures.tsx";
import { Row } from "./Row.tsx";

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

const cargoOf = ({ name, file }: InsertableData) => ({
  item: { tag: name, source: { from: file, family: familyOf(file) } },
});

export function Insert() {
  const [search, setSearch] = createSignal("");
  const components = createAnswer(() => {
    revision();

    return listed<InsertableData>(read("component.list", {}));
  });
  const images = createAnswer(() => {
    revision();

    return listImages();
  });
  // An edit changes no package, so this is read once each time the tab opens.
  const installed = createAnswer(() => listed<InstalledData>(read("component.installed", {})));

  const wanted = () => search().trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(wanted());
  const elements = () => ELEMENTS.filter(({ tag, text }) => matches(`${tag} ${text ?? ""}`));
  const found = () =>
    (components()?.items ?? []).filter(({ name, file }) => matches(`${name} ${file}`));
  const packaged = () =>
    (installed()?.items ?? []).filter(({ name, from }) => matches(`${name} ${from}`));

  const pictures = () => (images()?.items ?? []).filter(matches);

  const packages = () => [...new Set(packaged().map((one) => one.package))];
  const isAnswered = () => [components, images, installed].every((one) => one() !== undefined);
  const count = () => found().length + pictures().length + elements().length + packaged().length;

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
      <Show when={components()?.problem}>
        {(why) => <Problem what="The components" why={why()} retry={() => refresh(components)} />}
      </Show>
      <Show when={found().length > 0}>
        <Field label="Components">
          <For each={found()}>
            {(one) => <Row cargo={cargoOf(one)} note={one.file} off={needsFromCode(one.missing)} />}
          </For>
        </Field>
      </Show>
      <Show when={elements().length > 0}>
        <Field label="Elements">
          <For each={elements()}>{(item) => <Row cargo={{ item }} />}</For>
        </Field>
      </Show>
      <Pictures images={images} matches={matches} isSearch={wanted() !== ""} />

      <Show when={installed()?.problem}>
        {(why) => (
          <Problem what="The installed packages" why={why()} retry={() => refresh(installed)} />
        )}
      </Show>
      <For each={packages()}>
        {(name) => (
          <Package
            name={name}
            components={packaged().filter((one) => one.package === name)}
            isSearch={wanted() !== ""}
          />
        )}
      </For>
      <Show when={isAnswered() && count() === 0}>
        <Hint>Nothing matches “{search().trim()}”.</Hint>
      </Show>
    </div>
  );
}
