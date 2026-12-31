import type { Step } from "../project/step.ts";
import { ATTRIBUTE } from "../protocol.ts";
import { saysOf } from "./target.ts";

// The keys a flow presses. Typing is a fill, so it is not listed here.
const KEYS = new Set(["Enter", "Escape", "Tab"]);

const TEXT =
  "input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=file]),textarea";

// Hears a visitor's clicks, typing and keys in the page and turns each into the
// step that repeats it. `told` receives the steps in order.
//
// Typing records as one `fill` with the field's final value. It is told before
// whatever ends it (a click, a key, leaving the field), so the order of the
// steps is the order of the visitor's actions.
export function record(told: (step: Step) => void) {
  let on = false;
  let typing: HTMLInputElement | HTMLTextAreaElement | null = null;

  const target = (event: Event) =>
    event.target instanceof Element ? event.target.closest(`[${ATTRIBUTE}]`) : null;

  // The stamp, and the element's index among those with it when more than one
  // has it, which is the only time a replay needs an index.
  function where(node: Element): Pick<Step, "at" | "nth" | "says"> {
    const at = node.getAttribute(ATTRIBUTE) ?? "";
    const all = [...document.querySelectorAll(`[${ATTRIBUTE}="${CSS.escape(at)}"]`)];
    const says = saysOf(node);

    return all.length > 1 ? { at, nth: all.indexOf(node), says } : { at, says };
  }

  function typed() {
    const field = typing;
    typing = null;
    const node = field?.closest(`[${ATTRIBUTE}]`);
    if (field && node) told({ do: "fill", ...where(node), value: field.value });
  }

  // A replay runs the page, so it repeats the clicks the page scripts itself.
  function click(event: Event) {
    const node = target(event);
    if (!on || !node || !event.isTrusted) return;
    typed();
    told({ do: "click", ...where(node) });
  }

  function input(event: Event) {
    if (!on || !(event.target instanceof Element) || !event.target.matches(TEXT)) return;
    if (typing && typing !== event.target) typed();
    typing = event.target as HTMLInputElement;
  }

  function key(event: KeyboardEvent) {
    const node = target(event);
    if (!on || !node || !KEYS.has(event.key)) return;
    typed();
    told({ do: "press", ...where(node), key: event.key });
  }

  addEventListener("click", click, true);
  addEventListener("input", input, true);
  addEventListener("change", typed, true);
  addEventListener("focusout", typed, true);
  addEventListener("keydown", key, true);

  return {
    get on() {
      return on;
    },
    set(next: boolean) {
      if (on && !next) typed();
      on = next;
      typing = null;
    },
  };
}
