import { ChevronDown, ChevronRight } from "lucide";
import { createSignal, For, Show } from "solid-js";
import type { InstalledData } from "../../../src/protocol.ts";
import { Button } from "../parts/Button.tsx";
import { Icon } from "../parts/Icon.tsx";
import { needsFromCode } from "./needs.ts";
import { Row } from "./Row.tsx";

// A package can hold hundreds, and a search seldom needs more than the first.
const FIRST = 40;

const offOf = ({ missing, absent }: InstalledData) =>
  absent.length > 0 ? `Install ${absent.join(", ")} first` : needsFromCode(missing);

const cargoOf = ({ name, from, family }: InstalledData) => ({
  item: { tag: name, source: { from, family } },
});

// The components of one installed package. It is closed until the person opens
// it or searches, so that the project's own components stay the first thing.
export function Package(props: { name: string; components: InstalledData[]; isSearch: boolean }) {
  const [isOpened, setOpened] = createSignal(false);
  const [isWhole, setWhole] = createSignal(false);

  const isOpen = () => props.isSearch || isOpened();
  const ready = () => props.components.filter((one) => !offOf(one));
  const ordered = () => [...ready(), ...props.components.filter((one) => offOf(one))];
  const shown = () => (isWhole() ? ordered() : ordered().slice(0, FIRST));

  return (
    <section class="border-b border-line px-3 py-1.5" data-package={props.name}>
      <h2>
        <button
          type="button"
          class="-mx-1.5 flex h-8 w-[calc(100%+12px)] items-center gap-2 rounded-md px-1.5 text-left hover:bg-raised"
          aria-expanded={isOpen() ? "true" : "false"}
          onClick={() => setOpened((opened) => !opened)}
        >
          <Icon icon={isOpen() ? ChevronDown : ChevronRight} size={14} />
          <span class="min-w-0 flex-1 truncate font-medium" title={props.name}>
            {props.name}
          </span>
          <span class="text-small text-muted tabular-nums">{props.components.length}</span>
        </button>
      </h2>

      <Show when={isOpen()}>
        <For each={shown()}>
          {(one) => <Row cargo={cargoOf(one)} note={one.from} off={offOf(one)} />}
        </For>
        <Show when={shown().length < ordered().length}>
          <div class="py-1.5">
            <Button onClick={() => setWhole(true)}>Show all {ordered().length}</Button>
          </div>
        </Show>
      </Show>
    </section>
  );
}
