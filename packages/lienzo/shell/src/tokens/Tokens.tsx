import { For, Show } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { apply } from "../state/edits.ts";
import { readingTokens, tokens } from "../state/tokens.ts";
import { groupsOf, labelOf } from "./names.ts";

function Row(props: { token: TokenData }) {
  const set = (value: string) =>
    apply("token.set", { name: props.token.name, value, file: props.token.file });

  return (
    <ValueRow
      name={props.token.name}
      label={labelOf(props.token.name)}
      value={props.token.value}
      title={`${props.token.name} in ${props.token.file}`}
      set={set}
    />
  );
}

export function Tokens() {
  const groups = () => groupsOf(tokens());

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
            <Field label={group.name}>
              <For each={group.tokens}>{(token) => <Row token={token} />}</For>
            </Field>
          )}
        </For>
      </Show>
    </div>
  );
}
