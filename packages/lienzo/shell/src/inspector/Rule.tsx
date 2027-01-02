import { For, Show } from "solid-js";
import type { Result, RuleData } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { TextField } from "../parts/TextField.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { apply } from "../state/source/edits.ts";
import { setNotice } from "../state/link/notice.ts";
import { tokens } from "../state/source/tokens.ts";
import { tryRule } from "../state/source/writing.ts";
import { fitting } from "../tokens/fits.ts";
import { offering, offeringAfter } from "../tokens/offer.ts";
import { TokenPicker } from "../tokens/TokenPicker.tsx";

type Set = (property: string, value: string) => Promise<Result>;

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
      setNotice("Write the declaration as property: value, for example gap: 8px");
      return;
    }

    const result = await props.set(...declaration);
    if (result.ok) input.value = "";
  }

  return (
    <form class="mt-2" onSubmit={submit}>
      <TextField
        ref={input}
        mono
        name="declaration"
        aria-label="Add declaration"
        class="text-small"
        placeholder="Add, for example gap: 8px"
      />
    </form>
  );
}

export function Rule(props: { rule: RuleData; background?: string }) {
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
    <Field label="CSS rule">
      <Show when={props.rule.condition}>
        <div class="font-mono text-small text-accent-ink" data-condition>
          {props.rule.condition}
        </div>
      </Show>

      <div class="font-mono text-small">{props.rule.selector}</div>

      <div class="mb-2 font-mono text-small break-all text-muted">{props.rule.file}</div>

      <For each={props.rule.declarations.map((declaration) => declaration.property)}>
        {(property) => (
          <ValueRow
            name={property}
            label={property}
            property={property}
            value={valueOf(property)}
            set={offering(property, (value) => set(property, value))}
            colorTokens={fitting(tokens(), "color")}
            background={property === "color" ? props.background : undefined}
            attempt={() => offeringAfter(property, tryRule(props.rule, property))}
          >
            <TokenPicker
              property={property}
              value={valueOf(property)}
              set={(value) => void set(property, value)}
            />
          </ValueRow>
        )}
      </For>

      <AddDeclaration set={set} />
    </Field>
  );
}
