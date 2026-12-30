import Plus from "lucide-solid/icons/plus";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Button } from "../parts/Button.tsx";
import { createFinder, hasWords } from "../parts/Finder.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { TextField } from "../parts/TextField.tsx";
import { addFrame } from "../state/frames.ts";
import { asked, findPages, pages, parameterOf, setAsked, type Page } from "../state/pages.ts";
import { STILL_BELOW_ZOOM } from "../state/tier.ts";
import { fitFrames } from "../state/view.ts";

const SCREENS = [
  { name: "Phone", width: 390 },
  { name: "Tablet", width: 768 },
  { name: "Laptop", width: 1280 },
  { name: "Desktop", width: 1536 },
];
const ON_ENTER = 1280;

// The page typed in full comes first, then the ones that start the same. An
// address no list knows is a page too: the last one, so that Enter on the start
// of an address opens the page it finds.
function matching(typed: string): Page[] {
  const distance = ({ label }: Page) => (label === typed ? 0 : label.startsWith(typed) ? 1 : 2);
  const found = pages()
    .filter(({ label }) => hasWords(label, typed))
    .sort((one, other) => distance(one) - distance(other));

  const isNew = typed.startsWith("/") && !found.some(({ label }) => label === typed);
  return isNew ? [...found, { label: typed, path: typed }] : found;
}

// Opens a page of the project on the canvas: which one, and on which screen.
export function AddFrame() {
  let popover!: HTMLDivElement;
  let input!: HTMLInputElement;
  const [typed, setTyped] = createSignal("");

  const rows = createMemo(() => matching(typed().trim()));
  const { row, field, Rows, restart } = createFinder({
    rows,
    clickTakes: false,
    take: () => add(ON_ENTER),
  });

  function type(address: string) {
    input.value = address;
    setTyped(address);
    restart();
  }

  // Selects the part that waits for a value, so that typing replaces it.
  function askFor(parameter: string, address: string) {
    type(address);
    input.focus();

    const start = address.indexOf(parameter);
    input.setSelectionRange(start, start + parameter.length);
  }

  function add(width: number) {
    const path = row()?.path;
    if (path === undefined) return input.focus();

    const parameter = parameterOf(path);
    if (parameter) return askFor(parameter, path);

    const added = addFrame(path, width);
    popover.hidePopover();
    queueMicrotask(() => fitFrames([added], STILL_BELOW_ZOOM));
  }

  createEffect(() => {
    const address = asked();
    if (address === undefined) return;

    setAsked(undefined);
    popover.showPopover();
    askFor(parameterOf(address)!, address);
  });

  return (
    <>
      <IconButton
        icon={Plus}
        label="Add frame"
        title="Open a page in a new frame"
        popovertarget="add-frame"
      />

      <div
        ref={popover}
        id="add-frame"
        popover="auto"
        class="popover tool-popover w-80 p-3"
        // The canvas has shortcuts on the window: Escape there drops the selection.
        on:keydown={(event: KeyboardEvent) => event.stopPropagation()}
        on:beforetoggle={(event: ToggleEvent) => {
          if (event.newState !== "open") return;

          type("");
          findPages();
        }}
      >
        <label class="block">
          <span class="text-small text-muted">Page</span>
          <TextField
            {...field}
            ref={input}
            name="page"
            placeholder="Find a page or type its address"
            autofocus
            class="mt-1"
            onInput={(event) => {
              setTyped(event.currentTarget.value);
              restart();
            }}
          />
        </label>

        <Rows label="Pages" class="mt-1.5 max-h-48 overflow-y-auto">
          {({ label }) => (
            <span class="truncate" title={label}>
              {label}
            </span>
          )}
        </Rows>

        <Show when={rows().length === 0}>
          <p class="mt-1.5 text-small text-muted">
            No page has these words. An address starts with /.
          </p>
        </Show>
        <Show when={typed().startsWith("/") && parameterOf(typed())}>
          {(parameter) => (
            <p class="mt-1.5 text-small text-muted">Type a value for {parameter()}.</p>
          )}
        </Show>

        <div role="group" aria-label="Screen" class="mt-3 grid grid-cols-2 gap-1.5">
          <For each={SCREENS}>
            {({ name, width }) => (
              <Button class="justify-between" onClick={() => add(width)}>
                {name}
                <span class="font-normal text-muted tabular-nums">{width}</span>
              </Button>
            )}
          </For>
        </div>
      </div>
    </>
  );
}
