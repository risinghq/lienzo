import { createResource, For, Show } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { apply, revision } from "../state/edits.ts";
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

async function read(): Promise<TokenData[]> {
  const result = await run("token.list", {});

  return result.ok ? (result.data as TokenData[]) : [];
}

export function Tokens() {
  const [tokens] = createResource(revision, read);
  const groups = () => groupsOf(tokens.latest ?? []);

  return (
    <div data-tokens>
      <Show
        when={groups().length > 0}
        fallback={
          <Show when={!tokens.loading}>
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
