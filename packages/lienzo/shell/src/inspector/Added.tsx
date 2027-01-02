import { For, Show } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { LiteralRow } from "../parts/LiteralRow.tsx";
import { addedAttributes, attributeValue, setAttribute } from "../state/source/added.ts";

function Attribute(props: { package: string; name: string }) {
  const attribute = () =>
    addedAttributes()?.attributes.find(
      (one) => one.package === props.package && one.name === props.name,
    );

  return (
    <Show when={attribute()}>
      {(attribute) => (
        <LiteralRow
          name={props.name}
          title={attribute().does}
          kind={attribute().kind}
          value={attributeValue(addedAttributes()!, attribute())}
          computed={attribute().state === "computed"}
          optional={{ fallback: attribute().fallback }}
          set={(value) => void setAttribute(addedAttributes()!.at, props.name, value)}
        />
      )}
    </Show>
  );
}

// What the installed packages can do to the selected element, such as the
// entrance it plays, under the name of each package.
export function Added() {
  const all = () => addedAttributes()?.attributes ?? [];
  const packages = () => [...new Set(all().map((one) => one.package))];
  const namesOf = (from: string) =>
    all()
      .filter((one) => one.package === from)
      .map(({ name }) => name);

  return (
    <For each={packages()}>
      {(from) => (
        <Field label={from}>
          <div data-added={from}>
            <For each={namesOf(from)}>{(name) => <Attribute package={from} name={name} />}</For>
          </div>
        </Field>
      )}
    </For>
  );
}
