import { createEffect, createMemo, createSignal, Show, untrack } from "solid-js";
import { rowsOf } from "../layers/rows.ts";
import { createFinder, hasWords } from "../parts/Finder.tsx";
import { readyActions, written, type Action } from "../state/actions.ts";
import { frames } from "../state/frames/frames.ts";
import { framesToSearch, readLayers, type Layer } from "../state/frames/layers.ts";
import { openPage } from "../state/frames/open-page.ts";
import { findPages, pages } from "../state/frames/pages.ts";
import { isFinding, setIsFinding } from "../state/lib/palette.ts";
import { goTo as goToPerson, nameOf, others, placeOf } from "../state/features/people.ts";
import { reveal } from "../state/frames/reveal.ts";
import { select, type Target } from "../state/frames/selection.ts";
import { fitFrames } from "../state/frames/view.ts";

type Row = Pick<Action, "label" | "keys" | "run"> & { group: string };

// Past these a person types one more word.
const MOST_LAYERS = 50;

const goTo = (): Row[] =>
  frames.map(({ id, path, width }) => ({
    label: `Go to ${path} at ${width}`,
    group: "Frame",
    run: () => fitFrames([id], 0),
  }));

const toPeople = (): Row[] =>
  others()
    .filter(placeOf)
    .map((person) => ({
      label: `Go to ${nameOf(person)}`,
      group: "Person",
      run: () => void goToPerson(person),
    }));

const toOpen = (): Row[] =>
  pages().map(({ label, path }) => ({
    label: `Open ${label}`,
    group: "Page",
    run: () => void openPage(path),
  }));

function goToLayer(target: Target) {
  select(target, false);
  void reveal(target.frame, target);
}

const layerRows = (layers: Layer[], page: string): Row[] =>
  rowsOf(layers, () => true, [], "").map(({ target, component, tag, text }) => ({
    label: [component, tag, text].filter(Boolean).join(" "),
    group: `Layer on ${page}`,
    run: () => goToLayer(target),
  }));

// The layers of every page on the canvas, in the order of their frames. Each
// page adds its own when it answers.
function createLayers(): () => Row[] {
  const [found, setFound] = createSignal<Row[][]>([]);

  framesToSearch().forEach(({ id, path }, place) => {
    readLayers(id).then(
      (layers) => setFound((all) => Object.assign([...all], { [place]: layerRows(layers, path) })),
      () => {},
    );
  });

  return () => found().flat();
}

// Mounted while it is open, so it starts with an empty search each time.
function Search(props: { close(): void }) {
  const [typed, setTyped] = createSignal("");
  const query = () => typed().trim();

  const actions = untrack(() => [...readyActions(), ...toPeople(), ...goTo()]);
  const layers = untrack(createLayers);
  const matching = (rows: Row[]) =>
    rows.filter(({ label, group }) => hasWords(`${label} ${group}`, query()));

  // A page has too many layers to read through, so they wait for a word.
  const rows = createMemo(() => [
    ...matching([...actions, ...toOpen()]),
    ...(query() ? matching(layers()).slice(0, MOST_LAYERS) : []),
  ]);

  const { field, Rows, restart } = createFinder({
    rows,
    clickTakes: true,
    take(row) {
      // The dialog gives the focus back first, as an action can move it.
      props.close();
      row.run();
    },
  });

  findPages();

  return (
    <>
      <input
        {...field}
        aria-label="Find a command, a page or a layer"
        placeholder="Find a command, a page or a layer"
        autofocus
        class="h-11 w-full shrink-0 border-b border-line bg-transparent px-4 outline-none placeholder:text-muted"
        onInput={(event) => {
          setTyped(event.currentTarget.value);
          restart();
        }}
      />

      <Rows label="Commands" class="min-h-0 overflow-y-auto p-1.5">
        {(row) => (
          <>
            <span class="min-w-0 flex-1 truncate">{row.label}</span>
            <span class="shrink-0 text-small text-muted">
              {row.keys ? written(row.keys[0]!) : row.group}
            </span>
          </>
        )}
      </Rows>

      <Show when={rows().length === 0}>
        <p class="px-4 pb-4 text-muted">No command, page or layer has these words.</p>
      </Show>
    </>
  );
}

// Everything the canvas can do or go to now, found by its words.
export function Palette() {
  let dialog!: HTMLDialogElement;

  createEffect(isFinding, (isOpen) => {
    if (isOpen) dialog.showModal();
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
