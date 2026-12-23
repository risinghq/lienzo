import { For, Show } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { apply } from "../state/edits.ts";
import { readingTokens, themesOf, tokens } from "../state/tokens.ts";
import { labelOf, namespaceOf, themeLabel } from "./names.ts";

function Value(props: { token: TokenData; label: string }) {
  const theme = () => props.token.theme;
  const name = () => [props.token.name, theme()].filter(Boolean).join(" for ");
  const set = (value: string) =>
    apply("token.set", {
      name: props.token.name,
      value,
      file: props.token.file,
      ...(theme() !== undefined && { theme: theme() }),
    });

  return (
    <ValueRow
      name={name()}
      label={props.label}
      value={props.token.value}
      title={`${name()} in ${props.token.file}`}
      set={set}
    />
  );
}

function Row(props: { token: TokenData }) {
  return (
    <>
      <Value token={props.token} label={labelOf(props.token.name)} />
      <For each={themesOf(props.token)}>
        {(token) => (
          <div class="pl-3 text-muted" data-theme-value>
            <Value token={token} label={themeLabel(token.theme ?? "")} />
          </div>
        )}
      </For>
    </>
  );
}

export function Tokens() {
  const groups = () => [...new Set(tokens().map(({ name }) => namespaceOf(name)))];
  const held = (group: string) => tokens().filter(({ name }) => namespaceOf(name) === group);

  return (
    <div data-tokens>
      <Show
        when={groups().length > 0}
        fallback={
          <Show when={!readingTokens()}>
            <Hint>This project declares no variables in @theme or :root.</Hint>
          </Show>
        }
      >
        <For each={groups()}>
          {(group) => (
            <Field label={group}>
              <For each={held(group)}>{(token) => <Row token={token} />}</For>
            </Field>
          )}
        </For>
      </Show>
    </div>
  );
}
