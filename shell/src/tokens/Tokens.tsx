import { createResource, For, Show } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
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
      title={`${props.token.name} en ${props.token.file}`}
      set={set}
    />
  );
}

async function read(): Promise<TokenData[]> {
  const result = await run("token.list", {});

  return result.ok ? (result.data as TokenData[]) : [];
}

// The project's design tokens, grouped by namespace. A change rewrites the
// stylesheet that declares the token.
export function Tokens() {
  // Read again after each edit, like the inspector, so undo shows here too.
  const [tokens] = createResource(revision, read);
  const groups = () => groupsOf(tokens.latest ?? []);

  return (
    <aside class="z-20 w-64 shrink-0 overflow-y-auto border-r border-line bg-panel" data-tokens>
      <Show
        when={groups().length > 0}
        fallback={
          <Show when={!tokens.loading}>
            <p class="px-3 py-4 text-muted">
              Este proyecto no declara variables en @theme ni en :root.
            </p>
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
    </aside>
  );
}
