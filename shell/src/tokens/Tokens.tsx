import { createResource, For, Show } from "solid-js";
import type { TokenData } from "../../../src/protocol.ts";
import { run } from "../api.ts";
import { Field } from "../parts/Field.tsx";
import { apply, revision } from "../state/edits.ts";
import { groupsOf, hexOf, labelOf } from "./names.ts";

function Row(props: { token: TokenData }) {
  const set = (value: string) =>
    apply("token.set", { name: props.token.name, value, file: props.token.file });

  return (
    <div class="flex items-center gap-2 py-1" title={`${props.token.name} en ${props.token.file}`}>
      <span class="min-w-0 flex-1 truncate font-mono" style={{ "font-size": "11px" }}>
        {labelOf(props.token.name)}
      </span>

      <Show when={hexOf(props.token.value)}>
        {(hex) => (
          <input
            type="color"
            aria-label={`Color de ${props.token.name}`}
            class="h-6 w-6 shrink-0 cursor-pointer rounded border border-line bg-white"
            value={hex()}
            onChange={(event) => set(event.currentTarget.value)}
          />
        )}
      </Show>

      <input
        name={props.token.name}
        aria-label={`Valor de ${props.token.name}`}
        autocomplete="off"
        spellcheck={false}
        class="w-24 shrink-0 rounded border border-line bg-white px-1.5 py-1 font-mono outline-none focus:border-accent"
        style={{ "font-size": "11px" }}
        value={props.token.value}
        onChange={(event) => set(event.currentTarget.value)}
      />
    </div>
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
