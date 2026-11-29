import { For, Show } from "solid-js";
import type { Result, RuleData } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { apply, setNotice } from "../state/edits.ts";

type Set = (property: string, value: string) => Promise<Result>;

// `color: red;` is the property `color` and the value `red`.
function declarationOf(text: string): [string, string] | undefined {
  const typed = text.trim().replace(/;$/, "");
  const colon = typed.indexOf(":");

  return colon > 0 ? [typed.slice(0, colon).trim(), typed.slice(colon + 1).trim()] : undefined;
}

function AddDeclaration(props: { set: Set }) {
  let input!: HTMLInputElement;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!input.value.trim()) return;

    const declaration = declarationOf(input.value);
    if (!declaration) {
      setNotice("Escribe la declaración como propiedad: valor, por ejemplo gap: 8px");
      return;
    }

    // A refused declaration stays in the field, so it can be corrected.
    const result = await props.set(...declaration);
    if (result.ok) input.value = "";
  }

  return (
    <form class="mt-2" onSubmit={submit}>
      <input
        ref={input}
        name="declaration"
        aria-label="Añadir declaración"
        placeholder="Añadir, por ejemplo gap: 8px"
        autocomplete="off"
        spellcheck={false}
        class="w-full rounded border border-line bg-raised px-2 py-1.5 font-mono outline-none focus:border-accent"
        style={{ "font-size": "12px" }}
      />
    </form>
  );
}

// A rule that styles the element: its selector, its stylesheet, a row per
// declaration and a field to add one.
export function Rule(props: { rule: RuleData }) {
  const set: Set = (property, value) =>
    apply("rule.set", {
      file: props.rule.file,
      selector: props.rule.selector,
      condition: props.rule.condition,
      property,
      value,
    });
  const valueOf = (property: string) =>
    props.rule.declarations.find((declaration) => declaration.property === property)?.value ?? "";

  return (
    <Field label="Regla CSS">
      <Show when={props.rule.condition}>
        <div class="font-mono text-accent" style={{ "font-size": "11px" }} data-condition>
          {props.rule.condition}
        </div>
      </Show>

      <div class="font-mono" style={{ "font-size": "12px" }}>
        {props.rule.selector}
      </div>

      <div class="mt-1 mb-2 font-mono break-all text-muted" style={{ "font-size": "11px" }}>
        {props.rule.file}
      </div>

      {/* Keyed by property, so a read after an edit keeps the field being
          typed in. */}
      <For each={props.rule.declarations.map((declaration) => declaration.property)}>
        {(property) => (
          <ValueRow
            name={property}
            label={property}
            value={valueOf(property)}
            set={(value) => void set(property, value)}
          />
        )}
      </For>

      <AddDeclaration set={set} />
    </Field>
  );
}
