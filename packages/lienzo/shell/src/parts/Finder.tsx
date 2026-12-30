import { createSignal, createUniqueId, For, type JSX } from "solid-js";

type FinderOptions<T> = {
  rows(): T[];

  // What Enter does with the current row.
  take(row: T): void;

  // In a list that is all there is to choose, the pointer is on the current row
  // and a click takes it. In one with more to choose after it, a click only
  // makes a row current.
  clickTakes: boolean;
};

// A field and the rows it finds. The focus stays in the field, whose arrow keys
// move through the rows.
export function createFinder<T>(options: FinderOptions<T>) {
  const id = createUniqueId();
  const optionId = (index: number) => `${id}-${index}`;
  const [current, setCurrent] = createSignal(0);

  const row = (): T | undefined => options.rows()[current()];

  function move(step: number) {
    const { length } = options.rows();
    if (length === 0) return;

    setCurrent((index) => (index + step + length) % length);
    document.getElementById(optionId(current()))?.scrollIntoView({ block: "nearest" });
  }

  function press(event: KeyboardEvent) {
    // The keys that end a composed character are not for the list.
    if (event.isComposing) return;

    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step && event.key !== "Enter") return;
    event.preventDefault();

    const chosen = row();
    if (step) move(step);
    else if (chosen) options.take(chosen);
  }

  // The attributes that make a field the list's.
  const field = {
    role: "combobox",
    autocomplete: "off",
    spellcheck: false,
    "aria-expanded": "true",
    "aria-autocomplete": "list",
    "aria-controls": id,
    get "aria-activedescendant"() {
      return row() ? optionId(current()) : undefined;
    },
    // On the field itself: a popover keeps its keys from the window, where Solid
    // would hear them.
    "on:keydown": press,
  } as const;

  function Rows(props: { label: string; class: string; children(row: T): JSX.Element }) {
    return (
      <ul
        id={id}
        role="listbox"
        aria-label={props.label}
        class={props.class}
        // A press would take the focus from the field.
        onMouseDown={(event) => event.preventDefault()}
      >
        <For each={options.rows()}>
          {(row, index) => (
            <li
              id={optionId(index())}
              role="option"
              aria-selected={index() === current()}
              class="flex h-8 cursor-default items-center gap-3 rounded-md px-2.5 hover:bg-raised/50 aria-selected:bg-raised"
              onPointerMove={() => options.clickTakes && setCurrent(index())}
              onClick={() => (options.clickTakes ? options.take(row) : setCurrent(index()))}
            >
              {props.children(row)}
            </li>
          )}
        </For>
      </ul>
    );
  }

  return { row, field, Rows, restart: () => setCurrent(0) };
}

// Every word typed has to be in the text, in any order.
export function hasWords(text: string, typed: string): boolean {
  const lower = text.toLowerCase();

  return typed
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lower.includes(word));
}
