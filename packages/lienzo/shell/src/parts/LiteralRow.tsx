import { For, Match, Switch } from "solid-js";
import { ValueRow } from "./ValueRow.tsx";

type Literal = string | number | boolean;

// One named value of the source: a list, a checkbox or a field, by what the
// value takes. `set` gets the new value as JSON, or nothing to leave it out.
export function LiteralRow(props: {
  name: string;
  title: string;
  kind: "string" | "number" | "boolean" | Literal[] | null;
  value: Literal | null;
  computed: boolean;
  // Absent for a value that cannot be left out.
  optional?: { fallback: Literal | null };
  set: (json: string | undefined) => void;
}) {
  const fallback = () => props.optional?.fallback ?? null;
  const choices = () => (Array.isArray(props.kind) ? props.kind : []);
  const others = () =>
    props.value === null || choices().includes(props.value) ? [] : [props.value];

  const check = (checked: boolean) => {
    const rests = props.optional !== undefined && checked === (fallback() ?? false);
    props.set(rests ? undefined : String(checked));
  };
  const type = (draft: string) => {
    if (draft === "" && props.optional) props.set(undefined);
    else props.set(props.kind === "string" ? JSON.stringify(draft) : draft);
  };

  const label = () => (
    <span class="w-24 shrink-0 truncate text-small text-muted">{props.name}</span>
  );

  return (
    <Switch>
      <Match when={props.computed || props.kind === null}>
        <div class="flex h-8 items-center gap-2" title={props.title}>
          {label()}
          <span class="text-small text-muted italic">computed</span>
        </div>
      </Match>

      <Match when={props.kind === "boolean"}>
        <label class="flex h-8 items-center gap-2" title={props.title}>
          {label()}
          <input
            type="checkbox"
            class="size-3.5 accent-accent"
            name={props.name}
            checked={(props.value ?? fallback()) === true}
            onChange={(event) => check(event.currentTarget.checked)}
          />
        </label>
      </Match>

      <Match when={Array.isArray(props.kind)}>
        <label class="flex items-center gap-2 py-0.5" title={props.title}>
          {label()}
          <select
            name={props.name}
            class="select min-w-0 flex-1 text-small"
            onChange={(event) => props.set(event.currentTarget.value || undefined)}
          >
            <option value="" selected={props.value === null}>
              {fallback() === null ? "not set" : `${fallback()} (default)`}
            </option>
            <For each={[...choices(), ...others()]}>
              {(choice) => (
                <option value={JSON.stringify(choice)} selected={choice === props.value}>
                  {String(choice)}
                </option>
              )}
            </For>
          </select>
        </label>
      </Match>

      <Match when={true}>
        <ValueRow
          name={props.name}
          label={props.name}
          value={String(props.value ?? "")}
          placeholder={String(fallback() ?? "")}
          title={props.title}
          verbatim={props.kind === "string"}
          set={type}
        />
      </Match>
    </Switch>
  );
}
