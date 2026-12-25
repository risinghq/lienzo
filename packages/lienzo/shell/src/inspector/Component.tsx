import { For, Show } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { LiteralRow } from "../parts/LiteralRow.tsx";
import {
  chooseComponent,
  chosenComponent,
  componentsAround,
  propValue,
  setProp,
  type Component as Used,
} from "../state/components.ts";

function Props(props: { component: Used }) {
  const names = () => props.component.props.map(({ name }) => name).join("\n");

  return (
    <For each={names().split("\n")}>
      {(name) => {
        const prop = () => props.component.props.find((one) => one.name === name);

        return (
          <Show when={prop()}>
            {(prop) => (
              <LiteralRow
                name={name}
                title={`${name} of <${props.component.name}>`}
                kind={prop().kind}
                value={propValue(props.component, prop())}
                computed={prop().state === "computed"}
                optional={{ fallback: prop().fallback }}
                set={(value) => void setProp(props.component, name, value)}
              />
            )}
          </Show>
        );
      }}
    </For>
  );
}

export function Component() {
  const all = () => componentsAround()?.components ?? [];
  const shown = () => all()[chosenComponent()];

  return (
    <>
      <Show when={shown()}>
        {(component) => (
          <Field label={`Props of <${component().name}>`}>
            <div data-component>
              <Show when={all().length > 1}>
                <select
                  aria-label="Component"
                  class="mb-1 w-full rounded border border-line bg-raised px-2 py-1.5"
                  onChange={(event) => chooseComponent(Number(event.currentTarget.value))}
                >
                  <For each={all()}>
                    {(one, index) => (
                      <option value={index()} selected={index() === chosenComponent()}>
                        {one.name}, {one.at}
                      </option>
                    )}
                  </For>
                </select>
              </Show>

              <Show when={all().length === 1}>
                <div class="mb-1 font-mono break-all text-muted" style={{ "font-size": "11px" }}>
                  {component().at}
                </div>
              </Show>

              <Props component={component()} />
            </div>
          </Field>
        )}
      </Show>

      <Show when={componentsAround()?.outdated}>
        <Field label="Component props">
          <p class="text-muted">
            The page shows a component from before its file changed. Reload the canvas to edit it.
          </p>
        </Field>
      </Show>
    </>
  );
}
