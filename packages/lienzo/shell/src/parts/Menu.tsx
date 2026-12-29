import { createSignal, onCleanup, Show, type JSX } from "solid-js";

const WIDTH = 224;
const MOST = 280;
const GAP = 4;

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

function placeBy(button: DOMRect) {
  const below = innerHeight - button.bottom - GAP;
  const left = Math.max(GAP, Math.min(button.right - WIDTH, innerWidth - WIDTH - GAP));

  return below >= Math.min(MOST, button.top)
    ? { left: `${left}px`, top: `${button.bottom + GAP}px`, bottom: "auto" }
    : { left: `${left}px`, top: "auto", bottom: `${innerHeight - button.top + GAP}px` };
}

// One line of a menu. With `checked` it is one of several to choose between.
export function MenuItem(props: {
  checked?: boolean;
  title?: string;
  pick: () => void;
  children: JSX.Element;
}) {
  return (
    <button
      type="button"
      role={props.checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={props.checked}
      title={props.title}
      class="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-raised focus:bg-raised focus:outline-none aria-checked:text-accent-ink"
      onClick={() => props.pick()}
    >
      {props.children}
    </button>
  );
}

// A button and the list it opens, at the button. The arrow keys go through the
// list, and what `children` draws exists only while it is open.
export function Menu(props: {
  label: string;
  title: string;
  sign: JSX.Element;
  // The class of the button.
  class: string;
  // Of the list.
  listClass?: string;
  children: (close: () => void) => JSX.Element;
}) {
  let button!: HTMLButtonElement;
  let menu!: HTMLDivElement;
  const [open, setOpen] = createSignal(false);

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

    const step = STEPS[event.key];
    if (step === undefined) return;

    event.preventDefault();
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open()}
        title={props.title}
        class={props.class}
        onClick={() => menu.togglePopover({ source: button })}
      >
        {props.sign}
      </button>

      <div
        ref={menu}
        popover="auto"
        role="menu"
        aria-label={props.label}
        class={`fixed m-0 overflow-y-auto rounded-lg border border-line bg-panel p-1 text-small text-ink shadow-lg ${props.listClass ?? ""}`}
        style={{ width: `${WIDTH}px`, "max-height": `${MOST}px` }}
        on:toggle={toggled}
        on:keydown={keyDown}
      >
        <Show when={open()}>{props.children(() => menu.hidePopover())}</Show>
      </div>
    </>
  );
}
