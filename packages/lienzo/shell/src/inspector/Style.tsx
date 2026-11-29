import { createResource, createSignal, For, Show } from "solid-js";
import type { RuleData, StyleData } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { ask } from "../state/bridge.ts";
import { apply, revision } from "../state/edits.ts";
import { frames } from "../state/frames.ts";
import { pageChanges } from "../state/layers.ts";
import type { Target } from "../state/selection.ts";
import { breakpointAt, edited, groups, shownValue } from "./properties.ts";

function computedOf(target: () => Target) {
  const [computed] = createResource(
    () => ({ target: target(), page: pageChanges(), revision: revision() }),
    ({ target: node }) =>
      ask(node.frame, "computed", { ref: node, properties: [...edited] }).catch(() => null),
  );

  return (): Record<string, string> => computed.latest ?? {};
}

function Reach(props: {
  narrow: string;
  everywhere: boolean;
  setEverywhere: (everywhere: boolean) => void;
}) {
  const option = (everywhere: boolean, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={props.everywhere === everywhere}
      class="rounded border px-2 py-1"
      classList={{
        "border-accent bg-accent text-on-accent": props.everywhere === everywhere,
        "border-line hover:border-muted": props.everywhere !== everywhere,
      }}
      onClick={() => props.setEverywhere(everywhere)}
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

export function Style(props: { target: Target; style: StyleData; rules: RuleData[] }) {
  const computed = computedOf(() => props.target);
  const [everywhere, setEverywhere] = createSignal(false);

  const breakpoint = () => {
    const frame = frames.find((candidate) => candidate.id === props.target.frame);
    const style = props.style;

    return style.source === "tailwind" && frame
      ? breakpointAt(style.breakpoints, frame.width)
      : undefined;
  };
  const variant = () => (everywhere() ? "" : (breakpoint()?.name ?? ""));

  const held = () => {
    const style = props.style;
    if (style.source !== "rule") return undefined;

    return props.rules
      .filter(
        (rule) =>
          rule.file === style.file && rule.selector === style.selector && rule.condition !== "",
      )
      .at(-1)?.condition;
  };

  const narrow = () => {
    const reached = breakpoint();
    if (reached) return `From ${reached.width} px (${reached.name})`;

    const condition = held();
    return condition && `Only with ${condition}`;
  };

  const set = (property: string, value: string) => {
    const style = props.style;
    const condition = everywhere() ? "" : (held() ?? "");

    void (style.source === "rule"
      ? apply("rule.set", {
          file: style.file,
          selector: style.selector,
          condition,
          property,
          value,
        })
      : apply("style.set", { at: props.target.at, property, value, variant: variant() }));
  };

  return (
    <div data-style>
      <Show when={narrow()}>
        {(label) => (
          <Field label="Style">
            <Reach narrow={label()} everywhere={everywhere()} setEverywhere={setEverywhere} />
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
                  set={(value) => set(property, value)}
                />
              )}
            </For>
          </Field>
        )}
      </For>
    </div>
  );
}
