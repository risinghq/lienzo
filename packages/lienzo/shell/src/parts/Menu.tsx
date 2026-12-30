import { createSignal, onCleanup, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { TipButton } from "./Tooltip.tsx";

const WIDTH = 224;
const MOST = 280;
const GAP = 4;

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

// Where a list opens in the window, in px, how tall it can get there, and the
// corner it grows from.
export type MenuPlace = {
  left: number;
  top?: number;
  bottom?: number;
  most: number;
  from: `${"top" | "bottom"} ${"left" | "right"}`;
};

function placeBy(button: DOMRect): MenuPlace {
  const below = innerHeight - button.bottom - GAP;
  const left = Math.max(GAP, Math.min(button.right - WIDTH, innerWidth - WIDTH - GAP));

  return below >= Math.min(MOST, button.top)
    ? { left, top: button.bottom + GAP, most: MOST, from: "top right" }
    : { left, bottom: innerHeight - button.top + GAP, most: MOST, from: "bottom right" };
}

const px = (value: number | undefined) => (value === undefined ? "auto" : `${value}px`);

// One line of a menu. With `checked` it is one of several to choose between.
// `isOff` keeps a line in its place while it can do nothing.
export function MenuItem(props: {
  checked?: boolean;
  isOff?: boolean;
  title?: string;
  // The keys that do the same.
  keys?: string;
  // Runs when the line is pointed at or walked to.
  point?: () => void;
  pick: () => void;
  children: JSX.Element;
}) {
  return (
    <button
      type="button"
      role={props.checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={props.checked === undefined ? undefined : props.checked ? "true" : "false"}
      disabled={props.isOff}
      title={props.title}
      class="flex w-full items-center gap-2 rounded px-2 py-1 text-left enabled:hover:bg-raised focus:bg-raised focus:outline-none disabled:opacity-45 aria-checked:text-accent-ink"
      onPointerEnter={() => props.point?.()}
      onFocus={() => props.point?.()}
      onClick={() => props.pick()}
    >
      {props.children}
      <Show when={props.keys}>
        <kbd class="ml-auto shrink-0 pl-3 font-sans text-muted">{props.keys}</kbd>
      </Show>
    </button>
  );
}

// The list of a menu, a popover that `ref` hands over to be opened. The arrow
// keys go through it, and what `children` draws exists only while it is open.
export function MenuList(props: {
  ref: (list: HTMLDivElement) => void;
  label: string;
  width: number;
  place: () => MenuPlace;
  class?: string;
  // Whether a line has the focus from the start, as after a press on a button.
  startsOnLine?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
  children: (close: () => void) => JSX.Element;
}) {
  let menu!: HTMLDivElement;
  const [open, setOpen] = createSignal(false);

  const items = () => [...menu.querySelectorAll<HTMLButtonElement>("button:enabled")];

  const closeOnScroll = (event: Event) => {
    if (!menu.contains(event.target as Node)) menu.hidePopover();
  };
  const stopWatching = () => window.removeEventListener("scroll", closeOnScroll, true);
  onCleanup(stopWatching);

  // Before the browser draws it, so it never shows empty or in its last place.
  function toggles(event: ToggleEvent) {
    if (event.newState !== "open") {
      stopWatching();
      setOpen(false);
      props.onClose?.();
      return;
    }

    const { left, top, bottom, most, from } = props.place();
    Object.assign(menu.style, {
      left: px(left),
      top: px(top),
      bottom: px(bottom),
      maxHeight: px(most),
      transformOrigin: from,
    });
    setOpen(true);
    props.onOpen?.();
    window.addEventListener("scroll", closeOnScroll, true);
  }

  function toggled(event: ToggleEvent) {
    if (event.newState !== "open") return;

    const chosen = menu.querySelector<HTMLElement>("[aria-checked=true]");
    (chosen ?? (props.startsOnLine ? items()[0] : undefined))?.focus();
  }

  // The canvas has shortcuts on the window: Escape there drops the selection.
  function keyDown(event: KeyboardEvent) {
    event.stopPropagation();

    const step = STEPS[event.key];
    if (step === undefined) return;

    event.preventDefault();
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const from = at < 0 && step < 0 ? 0 : at;
    all[(from + step + all.length) % all.length]?.focus();
  }

  return (
    <div
      ref={(node) => {
        menu = node;
        props.ref(node);
      }}
      popover="auto"
      data-enter="scale"
      role="menu"
      tabindex={-1}
      // The list has the focus as soon as it shows, so no key pressed before a
      // line gets it reaches the canvas.
      autofocus
      aria-label={props.label}
      class={`fixed m-0 overflow-y-auto rounded-lg border border-line bg-panel p-1 text-small text-ink shadow-lg outline-none ${props.class ?? ""}`}
      style={{ width: `${props.width}px` }}
      onBeforeToggle={toggles}
      onToggle={toggled}
      onKeyDown={keyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Show when={open()}>{props.children(() => menu.hidePopover())}</Show>
    </div>
  );
}

// A button and the list it opens, at the button.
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
  let list!: HTMLDivElement;
  const [open, setOpen] = createSignal(false);

  return (
    <>
      <TipButton
        ref={(node: HTMLButtonElement) => (button = node)}
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open() ? "true" : "false"}
        tip={{ text: props.title }}
        class={props.class}
        onClick={() => list.togglePopover({ source: button })}
      >
        {props.sign}
      </TipButton>

      <MenuList
        ref={(node) => (list = node)}
        label={props.label}
        width={WIDTH}
        class={props.listClass}
        place={() => placeBy(button.getBoundingClientRect())}
        startsOnLine
        onOpen={() => setOpen(true)}
        onClose={() => setOpen(false)}
      >
        {props.children}
      </MenuList>
    </>
  );
}
