import { createMemo, createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { TokenData } from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { Field } from "../parts/Field.tsx";
import { Hint } from "../parts/Hint.tsx";
import { Problem } from "../parts/Problem.tsx";
import { ValueRow } from "../parts/ValueRow.tsx";
import { setIsDesigning } from "../state/source/design.ts";
import { apply } from "../state/source/edits.ts";
import {
  missingFor,
  placeOf,
  readingTokens,
  readTokensAgain,
  themesOf,
  tokens,
  tokensIn,
  tokensProblem,
} from "../state/source/tokens.ts";
import { groupsOf, orderOf } from "./groups.ts";
import { choiceOf } from "../lib/themes.ts";
import { labelOf, themeLabel } from "../lib/token-names.ts";
import { fitting } from "./fits.ts";

const coloursFor = (name: string, theme?: string) =>
  fitting(
    tokensIn(theme).filter((token) => token.name !== name),
    "color",
  );

function Value(props: { token: TokenData; label: string; children?: JSX.Element }) {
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
      colorTokens={coloursFor(props.token.name, theme())}
    >
      {props.children}
    </ValueRow>
  );
}

// A theme on the canvas that gives the token no value shows the one it falls
// back to. What is typed there becomes the theme's own.
function Missing(props: { token: TokenData; place: string }) {
  const place = () => placeOf(props.place);
  const name = () => `${props.token.name} for ${place()?.theme}`;

  return (
    <ValueRow
      name={name()}
      label={themeLabel(place()?.theme ?? "")}
      value=""
      placeholder={props.token.value}
      title={`${name()}, not set. A value is added to ${place()?.file}`}
      set={(value) => apply("token.set", { name: props.token.name, value, ...place() })}
      colorTokens={coloursFor(props.token.name, place()?.theme)}
    />
  );
}

// A token's value and the one of each theme, to set.
export function TokenRow(props: { token: TokenData }) {
  const [adding, setAdding] = createSignal(false);
  const missing = () => missingFor(props.token);
  const names = () => [...new Set(missing().map((key) => choiceOf(placeOf(key)?.theme ?? "")))];

  return (
    <div class="group">
      <Value token={props.token} label={labelOf(props.token.name)}>
        <Show when={missing().length > 0 && !adding()}>
          <button
            type="button"
            class="absolute top-0 right-0 h-full rounded-r-md bg-raised px-1.5 text-small text-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-accent-ink"
            aria-label={`Add a value of ${props.token.name} for ${names().join(", ")}`}
            onClick={() => setAdding(true)}
          >
            + {names().join(", ")}
          </button>
        </Show>
      </Value>
      <For each={themesOf(props.token)}>
        {(token) => (
          <div class="pl-3 text-muted" data-theme-value>
            <Value token={token} label={themeLabel(token.theme ?? "")} />
          </div>
        )}
      </For>
      <For each={adding() ? missing() : []}>
        {(place) => (
          <div class="pl-3 text-muted" data-theme-missing>
            <Missing token={props.token} place={place} />
          </div>
        )}
      </For>
    </div>
  );
}

export function Tokens() {
  const groups = createMemo(() => groupsOf(tokens()));
  const held = (group: string) => tokens().filter(({ name }) => groups().get(name) === group);

  return (
    <div data-tokens>
      <div class="px-3 pb-3">
        <Button class="w-full" onClick={() => setIsDesigning(true)}>
          Open the design system
        </Button>
      </div>
      <Show when={tokensProblem()}>
        {(why) => <Problem what="The tokens" why={why()} retry={readTokensAgain} />}
      </Show>
      <Show
        when={groups().size > 0}
        fallback={
          <Show when={!readingTokens() && !tokensProblem()}>
            <Hint>This project declares no variables in @theme or :root.</Hint>
          </Show>
        }
      >
        <For each={orderOf(groups())}>
          {(group) => (
            <Field label={group}>
              <For each={held(group)}>{(token) => <TokenRow token={token} />}</For>
            </Field>
          )}
        </For>
      </Show>
    </div>
  );
}
