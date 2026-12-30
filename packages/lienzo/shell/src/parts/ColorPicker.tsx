import { createSignal, flush, onCleanup, Show } from "solid-js";
import { clamp } from "./color.ts";
import { ColorEditor, type ColorEditorProps } from "./ColorEditor.tsx";
import { ColorSwatch } from "./ColorSwatch.tsx";
import { resolveColor } from "./colorValue.ts";
import styles from "./ColorPicker.module.css";

const EDGE = 8;
// The height of the notes a colour can add while it changes.
const NOTES = 56;

export function ColorPicker(props: Omit<ColorEditorProps, "close"> & { name: string }) {
  let button!: HTMLButtonElement;
  let popover!: HTMLDivElement;
  const [open, setOpen] = createSignal(false);
  const close = () => popover.hidePopover();

  // Beside the panel that holds the button, so the panel stays in view, or over
  // it where the window has no room. A note that appears during a drag makes the
  // picker taller, never moves it: the pointer is on a surface in it.
  function place() {
    const anchor = button.getBoundingClientRect();
    const beside = (button.closest("aside") ?? button).getBoundingClientRect();
    // Its size at rest, as it still grows into it.
    const { offsetWidth: width, offsetHeight: height } = popover;

    const sides = [beside.left - width - EDGE, beside.right + EDGE];
    const free = sides.find((left) => left >= EDGE && left + width <= innerWidth - EDGE);
    const left = free ?? clamp(anchor.right - width, EDGE, innerWidth - width - EDGE);
    const top = Math.max(EDGE, Math.min(anchor.top, innerHeight - height - NOTES - EDGE));

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
    popover.style.transformOrigin = `${left < anchor.left ? "right" : "left"} ${anchor.top - top}px`;
    popover.style.maxHeight = `${innerHeight - top - EDGE}px`;
  }

  const scrolled = (event: Event) => {
    if (!popover.contains(event.target as Node)) close();
  };
  const unwatch = () => {
    window.removeEventListener("resize", place);
    window.removeEventListener("scroll", scrolled, true);
  };
  onCleanup(unwatch);

  function toggled(event: ToggleEvent) {
    const opening = event.newState === "open";
    setOpen(opening);
    if (!opening) {
      unwatch();
      button.focus({ preventScroll: true });
      return;
    }

    // What the popover holds gives it its size.
    flush();
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", scrolled, true);
    popover.querySelector<HTMLElement>("[role=slider]")?.focus({ preventScroll: true });
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        class={styles.button}
        aria-label={`Colour of ${props.name}`}
        aria-haspopup="dialog"
        aria-expanded={open() ? "true" : "false"}
        title="Choose colour"
        onClick={() => popover.togglePopover({ source: button })}
      >
        <ColorSwatch value={resolveColor(props.value, props.tokens)} />
      </button>

      <div
        ref={popover}
        role="dialog"
        popover="auto"
        data-enter="scale"
        aria-label={`Colour of ${props.name}`}
        class={styles.popover}
        onToggle={toggled}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            close();
          }
        }}
        onKeyUp={(event) => event.stopPropagation()}
      >
        <Show when={open()}>
          <ColorEditor {...props} close={close} />
        </Show>
      </div>
    </>
  );
}
