import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import type { RuleData, StyleData } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { apply, revision } from "../state/edits.ts";
import { frames } from "../state/frames.ts";
import { pageChanges } from "../state/layers.ts";
import { nodeOf, type Target } from "../state/selection.ts";
import { breakpointAt, edited, groups, shownValue } from "./properties.ts";

// Bumped when the node's attributes or the page's stylesheets change: a hot
// update restyles a node without replacing it.
function restyles(node: () => Element | undefined) {
  const [count, setCount] = createSignal(0, { equals: false });

  createEffect(() => {
    const current = node();
    if (!current) return;

    const observer = new MutationObserver(() => setCount(0));
    observer.observe(current, { attributes: true });
    observer.observe(current.ownerDocument.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    onCleanup(() => observer.disconnect());
  });

  return count;
}

// Each edited property as the browser computes it for the node.
function computedOf(target: () => Target) {
  const node = createMemo(() => {
    pageChanges();
    return nodeOf(target());
  });
  const restyled = restyles(node);

  return createMemo(() => {
    restyled();
    revision();

    const current = node();
    const view = current?.ownerDocument.defaultView;
    if (!current || !view) return {} as Record<string, string>;

    const style = view.getComputedStyle(current);

    return Object.fromEntries(
      edited.map((property) => [property, style.getPropertyValue(property)]),
    );
  });
}

// Where an edit applies: every screen, or the screens the frame stands for.
function Reach(props: {
  narrow: string;
  everywhere: boolean;
  setEverywhere: (everywhere: boolean) => void;
}) {
  const option = (everywhere: boolean, label: string) => (
    <button
      role="radio"
      aria-checked={props.everywhere === everywhere}
      class="rounded border px-2 py-1"
      classList={{
        "border-accent bg-accent text-white": props.everywhere === everywhere,
        "border-line hover:border-muted": props.everywhere !== everywhere,
      }}
      onClick={() => props.setEverywhere(everywhere)}
    >
      {label}
    </button>
  );

  return (
    <div role="radiogroup" aria-label="Dónde se aplica" class="flex flex-wrap gap-1">
      {option(false, props.narrow)}
      {option(true, "Todas las pantallas")}
    </div>
  );
}

// The element's style as CSS properties. A field shows what the browser
// computes in the selected frame; a change writes the class the theme names,
// or the CSS module rule. In a frame a breakpoint reaches, the change holds
// from that breakpoint up, and in a frame where a conditional rule with the
// rule's selector holds, the change goes in the last such rule, unless "Todas
// las pantallas" is chosen. `rules` are the rules that hold in the frame.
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
    if (reached) return `Desde ${reached.width} px (${reached.name})`;

    const condition = held();
    return condition && `Solo con ${condition}`;
  };

  // A rule is written by stylesheet and selector: it may be one that no class
  // attribute of the element names, as a plain stylesheet's `.card > p`.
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
          <Field label="Estilo">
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
                  title={`${property}, como lo calcula el navegador en este marco`}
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
