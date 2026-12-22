import { createResource, For, Show } from "solid-js";
import { Field } from "../parts/Field.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { ask } from "../state/bridge.ts";
import { revision } from "../state/edits.ts";
import { pageChanges } from "../state/layers.ts";
import type { Target } from "../state/selection.ts";
import { everywhere, narrowReach, setEverywhere, setStyle } from "../state/writing.ts";
import { TokenPicker } from "../tokens/TokenPicker.tsx";
import { edited, groups, shownValue } from "./properties.ts";

function computedOf(target: () => Target) {
  const [computed] = createResource(
    () => ({ target: target(), page: pageChanges(), revision: revision() }),
    ({ target: node }) =>
      ask(node.frame, "computed", { ref: node, properties: [...edited] }).catch(() => null),
  );

  return (): Record<string, string> => computed.latest ?? {};
}

function Reach(props: { narrow: string }) {
  const option = (wide: boolean, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={everywhere() === wide}
      class="rounded border px-2 py-1"
      classList={{
        "border-accent bg-accent text-on-accent": everywhere() === wide,
        "border-line hover:border-muted": everywhere() !== wide,
      }}
      onClick={() => setEverywhere(wide)}
    >
      {label}
    </button>
  );

  return (
    <div role="radiogroup" aria-label="Where it applies" class="flex flex-wrap gap-1">
      {option(false, props.narrow)}
      {option(true, "All screens")}
    </div>
  );
}

export function Style(props: { target: Target }) {
  const computed = computedOf(() => props.target);

  return (
    <div data-style>
      <Show when={narrowReach()}>
        {(label) => (
          <Field label="Style">
            <Reach narrow={label()} />
          </Field>
        )}
      </Show>

      <For each={groups}>
        {(group) => (
          <Field label={group.label}>
            <For each={group.properties}>
              {(property) => (
                <ValueRow
                  name={`style-${property}`}
                  label={property}
                  value={shownValue(computed()[property] ?? "")}
                  title={`${property}, as the browser computes it in this frame`}
                  set={(value) => void setStyle(property, value)}
                >
                  <TokenPicker
                    property={property}
                    value={shownValue(computed()[property] ?? "")}
                    set={(value) => void setStyle(property, value)}
                  />
                </ValueRow>
              )}
            </For>
          </Field>
        )}
      </For>
    </div>
  );
}
