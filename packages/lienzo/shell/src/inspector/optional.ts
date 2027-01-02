import { createSignal, flush } from "solid-js";
import { selected } from "../state/frames/selection.ts";
import { statedStyle } from "../state/source/writing.ts";
import type { Look } from "./look.ts";
import type { Edited } from "./properties.ts";

export type Optional = { of: Edited; label: string };

// What the browser gives a property nobody set.
const REST = ["", "auto", "none", "0px", "visible"];

// The properties few elements set. One shows when it is set, or once the user
// adds it, until another element is selected.
export function createOptional(look: Look) {
  const [added, setAdded] = createSignal<{ at?: string; properties: Edited[] }>({ properties: [] });
  const here = () => (added().at === selected()?.at ? added().properties : []);

  const shows = (property: Edited) =>
    here().includes(property) ||
    look.isMixed(property) ||
    statedStyle(property) !== undefined ||
    !REST.includes(look(property));

  function add(property: Edited) {
    setAdded({ at: selected()?.at, properties: [...here(), property] });
    flush();

    const control = document.querySelector<HTMLElement>(
      `[data-inspector] [name="style-${property}"]`,
    );

    control?.focus({ preventScroll: true });
    // What is typed next takes the place of the value it had.
    if (control instanceof HTMLInputElement) control.select();
  }

  return { shows, add };
}

export type OptionalStyles = ReturnType<typeof createOptional>;
