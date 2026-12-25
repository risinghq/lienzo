import { createSignal, For, onCleanup, Show } from "solid-js";
import { tokens } from "../state/tokens.ts";
import { fitting, standingFor, type Fitting } from "./fits.ts";
import { labelOf } from "./names.ts";

const WIDTH = 224;
const MOST = 280;
const GAP = 4;

function placeBy(button: DOMRect) {
  const below = innerHeight - button.bottom - GAP;
  const left = Math.max(GAP, Math.min(button.right - WIDTH, innerWidth - WIDTH - GAP));

  return below >= Math.min(MOST, button.top)
    ? { left: `${left}px`, top: `${button.bottom + GAP}px`, bottom: "auto" }
    : { left: `${left}px`, top: "auto", bottom: `${innerHeight - button.top + GAP}px` };
}

function Item(props: { token: Fitting; current: boolean; pick: () => void }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={props.current}
      title={props.token.name}
      class="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-raised focus:bg-raised focus:outline-none aria-checked:text-accent-ink"
      onClick={() => props.pick()}
    >
      <Show when={CSS.supports("color", props.token.value)}>
        <span
          class="h-3 w-3 shrink-0 rounded-sm border border-line"
          style={{ "background-color": props.token.value }}
        />
      </Show>
      <span class="min-w-0 flex-1 truncate">{labelOf(props.token.name)}</span>
      <span class="max-w-24 truncate text-muted">{props.token.value}</span>
    </button>
  );
}

// Lists the tokens a property can take. It draws nothing when none fits. Its
// button lies over the end of a value field and shows when the field is pointed
// at, so that a row of fields stays quiet.
export function TokenPicker(props: {
  property: string;
  value: string;
  set: (value: string) => void;
}) {
  let button!: HTMLButtonElement;
  let menu!: HTMLDivElement;
  const [open, setOpen] = createSignal(false);
  const fits = () => fitting(tokens(), props.property);

  const items = () => [...menu.querySelectorAll("button")];

  const closeOnScroll = (event: Event) => {
    if (!menu.contains(event.target as Node)) menu.hidePopover();
  };
  const stopWatching = () => window.removeEventListener("scroll", closeOnScroll, true);
  onCleanup(stopWatching);

  function toggled(event: ToggleEvent) {
    if (event.newState !== "open") {
      setOpen(false);
      stopWatching();
      return;
    }

    Object.assign(menu.style, placeBy(button.getBoundingClientRect()));
    setOpen(true);
    window.addEventListener("scroll", closeOnScroll, true);
    (menu.querySelector<HTMLElement>("[aria-checked=true]") ?? items()[0])?.focus();
  }

  // The canvas has shortcuts on the window: Escape there drops the selection.
  function keyDown(event: KeyboardEvent) {
    event.stopPropagation();

    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;

    event.preventDefault();
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  }

  function List() {
    const current = standingFor(fits(), props.property, props.value);

    return (
      <For each={fits()}>
        {(token) => (
          <Item
            token={token}
            current={current.includes(token.name)}
            pick={() => {
              menu.hidePopover();
              props.set(`var(${token.name})`);
            }}
          />
        )}
      </For>
    );
  }

  return (
    <Show when={fits().length > 0}>
      <button
        ref={button}
        type="button"
        aria-label={`Tokens for ${props.property}`}
        aria-haspopup="menu"
        aria-expanded={open()}
        title="Use a token"
        class="absolute top-0 right-0 grid h-full w-6 place-items-center rounded-r-md bg-raised text-muted opacity-0 group-hover/value:opacity-100 hover:text-accent-ink focus-visible:opacity-100 aria-expanded:text-accent-ink aria-expanded:opacity-100"
        onClick={() => menu.togglePopover({ source: button })}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor">
          <path d="M6 1 11 6 6 11 1 6Z" />
        </svg>
      </button>

      <div
        ref={menu}
        popover="auto"
        role="menu"
        aria-label={`Tokens for ${props.property}`}
        class="fixed m-0 overflow-y-auto rounded-lg border border-line bg-panel p-1 font-mono text-small text-ink shadow-lg"
        style={{ width: `${WIDTH}px`, "max-height": `${MOST}px` }}
        on:toggle={toggled}
        on:keydown={keyDown}
      >
        <Show when={open()}>
          <List />
        </Show>
      </div>
    </Show>
  );
}
