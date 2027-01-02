import { X } from "lucide";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import type { ComponentPart, TokenData } from "../../../src/protocol.ts";
import { hasWords } from "../parts/Finder.tsx";
import { Hint } from "../parts/Hint.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { Problem } from "../parts/Problem.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { TextField } from "../parts/TextField.tsx";
import {
  chosenPart,
  designData,
  designProblem,
  isDesigning,
  refreshDesign,
  setChosenPart,
  setIsDesigning,
} from "../state/source/design.ts";
import { tokens } from "../state/source/tokens.ts";
import { groupsOf, orderOf } from "../tokens/groups.ts";
import { labelOf } from "../lib/token-names.ts";
import { TokenRow } from "../tokens/Tokens.tsx";
import { Specimen } from "./Specimen.tsx";
import { Uses } from "./Uses.tsx";

type Kind = "tokens" | "components";

const whereOf = ({ file, from }: ComponentPart) => file ?? from ?? "";

const usesText = (uses: number | undefined) =>
  uses === undefined ? "" : uses === 0 ? "unused" : `${uses}`;

function Group(props: { label: string; children: JSX.Element }) {
  return (
    <section class="pb-6">
      <h3 class="pb-2 font-medium">{props.label}</h3>
      {props.children}
    </section>
  );
}

function TokenTile(props: { token: TokenData; uses?: number }) {
  return (
    <button
      type="button"
      aria-pressed={chosenPart() === props.token.name ? "true" : "false"}
      title={props.token.name}
      class="grid content-start gap-1.5 rounded-lg p-1.5 text-left hover:bg-raised aria-pressed:outline-2 aria-pressed:outline-accent"
      onClick={() => setChosenPart(props.token.name)}
    >
      <Specimen token={props.token} />
      <span class="flex gap-2 px-0.5">
        <span class="min-w-0 flex-1 truncate">{labelOf(props.token.name)}</span>
        <span class="shrink-0 text-small text-muted tabular-nums">{usesText(props.uses)}</span>
      </span>
      <span class="truncate px-0.5 text-small text-muted">{props.token.value}</span>
    </button>
  );
}

function TokenGroups(props: { matching: TokenData[] }) {
  const groups = createMemo(() => groupsOf(tokens()));
  const uses = createMemo(
    () => new Map(designData()?.tokens.map((token) => [token.name, token.uses])),
  );
  const held = (group: string) => props.matching.filter(({ name }) => groups().get(name) === group);
  const shown = () => orderOf(groups()).filter((group) => held(group).length > 0);

  return (
    <For each={shown()}>
      {(group) => (
        <Group label={group}>
          <div class="-mx-1.5 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-1">
            <For each={held(group)}>
              {(token) => <TokenTile token={token} uses={uses().get(token.name)} />}
            </For>
          </div>
        </Group>
      )}
    </For>
  );
}

function ComponentLine(props: { part: ComponentPart }) {
  return (
    <button
      type="button"
      aria-pressed={chosenPart() === props.part.key ? "true" : "false"}
      class="flex h-8 w-full items-center gap-4 rounded-md px-2 text-left hover:bg-raised aria-pressed:bg-raised aria-pressed:text-accent-ink"
      onClick={() => setChosenPart(props.part.key)}
    >
      <span class="w-2/5 min-w-0 shrink-0 truncate">{props.part.name}</span>
      <span class="min-w-0 flex-1 truncate text-small text-muted">{props.part.file}</span>
      <span class="shrink-0 text-small text-muted tabular-nums">{usesText(props.part.uses)}</span>
    </button>
  );
}

const OWN = "This project";

// The project's own first, then those of each package, the most used first.
function ComponentGroups(props: { matching: ComponentPart[] }) {
  const groups = createMemo(() => {
    const byUse = props.matching.toSorted((one, other) => other.uses - one.uses);
    const found = Map.groupBy(byUse, ({ from }) => from ?? OWN);

    return [...found].toSorted(([one], [other]) => Number(other === OWN) - Number(one === OWN));
  });

  return (
    <For each={groups()} keyed={([label]) => label}>
      {(entry) => (
        <Group label={entry()[0]}>
          <div class="-mx-2">
            <For each={entry()[1]} keyed={({ key }) => key}>
              {(part) => <ComponentLine part={part()} />}
            </For>
          </div>
        </Group>
      )}
    </For>
  );
}

// What is chosen, and where it is used. A token's values are set here too.
function Chosen(props: { close: () => void }) {
  const values = () => tokens().filter(({ name }) => name === chosenPart());
  const component = () => designData()?.components.find(({ key }) => key === chosenPart());

  return (
    <aside
      aria-label="Uses"
      class="min-h-0 overflow-y-auto border-line pb-4 max-md:h-2/5 max-md:border-t md:w-80 md:border-l"
    >
      <Show
        when={chosenPart()}
        fallback={<Hint class="px-4">Choose a token or a component to see where it is used.</Hint>}
      >
        <div class="border-b border-line px-4 py-3" data-chosen-part>
          <h2 class="pb-1 font-medium break-all">{component()?.name ?? chosenPart()}</h2>
          <Show when={component()}>
            {(part) => <p class="text-small break-all text-muted">{whereOf(part())}</p>}
          </Show>
          <For each={values()}>
            {(token) => (
              <>
                <p class="pb-1 text-small break-all text-muted">{token.file}</p>
                <TokenRow token={token} />
              </>
            )}
          </For>
        </div>
        <Uses close={props.close} />
      </Show>
    </aside>
  );
}

function Sheet(props: { close: () => void }) {
  const [kind, setKind] = createSignal<Kind>("tokens");
  const [typed, setTyped] = createSignal("");
  const query = () => typed().trim();

  // One name can be declared in several stylesheets, and is one token.
  const named = createMemo(() =>
    [
      ...new Map(
        tokens()
          .toReversed()
          .map((token) => [token.name, token]),
      ).values(),
    ].toReversed(),
  );
  const matching = {
    tokens: createMemo(() =>
      named().filter(({ name, value }) => hasWords(`${name} ${value}`, query())),
    ),
    components: createMemo(() =>
      (designData()?.components ?? []).filter((part) =>
        hasWords(`${part.name} ${whereOf(part)}`, query()),
      ),
    ),
  };

  const isReading = () => !designData() && !designProblem();

  const Tab = (own: { kind: Kind; label: string }) => (
    <button
      type="button"
      aria-pressed={kind() === own.kind ? "true" : "false"}
      class="h-7 rounded-md px-2.5 text-muted hover:text-ink aria-pressed:bg-raised aria-pressed:text-ink"
      onClick={() => setKind(own.kind)}
    >
      {own.label}{" "}
      <span class="text-small text-muted tabular-nums">
        {own.kind === "components" && isReading() ? "" : matching[own.kind]().length}
      </span>
    </button>
  );

  return (
    <>
      <header class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2 pr-2 pl-4">
        <h1 class="font-medium">Design system</h1>
        <div class="flex gap-1">
          <Tab kind="tokens" label="Tokens" />
          <Tab kind="components" label="Components" />
        </div>
        <TextField
          type="search"
          name="design-search"
          aria-label="Search the design system"
          placeholder="Search"
          class="ml-auto max-w-56 min-w-24 flex-1"
          autofocus
          onInput={(event) => setTyped(event.currentTarget.value)}
        />
        <IconButton icon={X} label="Close" onClick={() => props.close()} />
      </header>

      <div class="flex min-h-0 flex-1 max-md:flex-col">
        <div class="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pt-4" data-parts>
          <Show when={designProblem()}>
            {(why) => <Problem what="The design system" why={why()} retry={refreshDesign} />}
          </Show>
          <Show when={kind() === "components" && isReading()}>
            <p class="flex items-center gap-2 text-muted">
              <Spinner /> Reading the components
            </p>
          </Show>

          <Show
            when={kind() === "tokens"}
            fallback={<ComponentGroups matching={matching.components()} />}
          >
            <TokenGroups matching={matching.tokens()} />
          </Show>

          <Show when={matching[kind()]().length === 0 && !isReading() && !designProblem()}>
            <p class="text-muted">
              {query()
                ? `No ${kind() === "tokens" ? "token" : "component"} has these words.`
                : kind() === "tokens"
                  ? "This project declares no variables in @theme or :root."
                  : "This project draws no components."}
            </p>
          </Show>
        </div>

        <Chosen close={props.close} />
      </div>
    </>
  );
}

// The tokens and components the project's code holds, each with the places that
// use it.
export function DesignSystem() {
  let dialog!: HTMLDialogElement;

  createEffect(isDesigning, (isOpen) => {
    if (isOpen) dialog.showModal();
  });

  // The canvas has shortcuts on the window. Escape in a value brings the old
  // one back, and anywhere else closes the sheet.
  function keyDown(event: KeyboardEvent) {
    event.stopPropagation();

    const isInValue = (event.target as Element).matches("[data-chosen-part] input");
    if (event.key === "Escape" && isInValue) event.preventDefault();
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Design system"
      class="popover top-1/2 left-1/2 h-[min(50rem,calc(100dvh-3rem))] w-[min(72rem,calc(100vw-1.5rem))] max-w-none -translate-1/2 flex-col overflow-hidden p-0 backdrop:bg-black/20 open:flex"
      onClose={() => setIsDesigning(false)}
      onClick={(event) => event.target === dialog && dialog.close()}
      onKeyDown={keyDown}
      onPaste={(event) => event.stopPropagation()}
    >
      <Show when={isDesigning()}>
        <Sheet close={() => dialog.close()} />
      </Show>
    </dialog>
  );
}
