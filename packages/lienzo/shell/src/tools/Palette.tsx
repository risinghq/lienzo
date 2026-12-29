import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { readyActions, written, type Action } from "../state/actions.ts";
import { frames } from "../state/frames.ts";
import { isFinding, setIsFinding } from "../state/palette.ts";
import { fitFrames } from "../state/view.ts";

type Row = Pick<Action, "label" | "keys" | "run"> & { group: string };

const goTo = (): Row[] =>
  frames.map(({ id, path, width }) => ({
    label: `Go to ${path} at ${width}`,
    group: "Frame",
    run: () => fitFrames([id], 0),
  }));

// Every word typed has to be in the row, in any order.
function matching(rows: Row[], query: string): Row[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  return rows.filter(({ label, group }) => {
    const text = `${label} ${group}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

const optionId = (index: number) => `command-${index}`;

// Mounted while it is open, so it starts with an empty search each time.
function Search(props: { close(): void }) {
  const [query, setQuery] = createSignal("");
  const [current, setCurrent] = createSignal(0);

  const all = [...readyActions(), ...goTo()];
  const rows = createMemo(() => matching(all, query()));

  createEffect(() => {
    document.getElementById(optionId(current()))?.scrollIntoView({ block: "nearest" });
  });

  function choose(row: Row | undefined) {
    if (!row) return;

    // The dialog gives the focus back first, as an action can move it.
    props.close();
    row.run();
  }

  function press(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const { length } = rows();

    if (step && length > 0) {
      event.preventDefault();
      setCurrent((index) => (index + step + length) % length);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(rows()[current()]);
    }
  }

  return (
    <>
      <input
        role="combobox"
        aria-label="Find a command"
        aria-expanded="true"
        aria-controls="commands"
        aria-activedescendant={rows().length > 0 ? optionId(current()) : undefined}
        placeholder="Find a command or a frame"
        autocomplete="off"
        spellcheck={false}
        autofocus
        class="h-11 w-full shrink-0 border-b border-line bg-transparent px-4 outline-none placeholder:text-muted"
        onInput={(event) => {
          setQuery(event.currentTarget.value);
          setCurrent(0);
        }}
        onKeyDown={press}
      />

      <ul id="commands" role="listbox" aria-label="Commands" class="min-h-0 overflow-y-auto p-1.5">
        <For each={rows()}>
          {(row, index) => (
            <li
              id={optionId(index())}
              role="option"
              aria-selected={index() === current()}
              class="flex h-8 cursor-default items-center gap-3 rounded-md px-2.5 aria-selected:bg-raised"
              onPointerMove={() => setCurrent(index())}
              onClick={() => choose(row)}
            >
              <span class="min-w-0 flex-1 truncate">{row.label}</span>
              <span class="shrink-0 text-small text-muted">
                {row.keys ? written(row.keys[0]!) : row.group}
              </span>
            </li>
          )}
        </For>
      </ul>

      <Show when={rows().length === 0}>
        <p class="px-4 pb-4 text-muted">No command has these words.</p>
      </Show>
    </>
  );
}

// Everything the canvas can do now, found by its words.
export function Palette() {
  let dialog!: HTMLDialogElement;

  createEffect(() => {
    if (isFinding()) dialog.showModal();
  });

  return (
    <dialog
      ref={dialog}
      aria-label="Commands"
      class="popover top-[14vh] left-1/2 max-h-[min(26rem,70vh)] w-[min(32rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-col overflow-hidden p-0 backdrop:bg-transparent open:flex"
      onClose={() => setIsFinding(false)}
      onClick={(event) => event.target === dialog && dialog.close()}
    >
      <Show when={isFinding()}>
        <Search close={() => dialog.close()} />
      </Show>
    </dialog>
  );
}
