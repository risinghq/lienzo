import { createEffect, createMemo, createSignal, Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { frames } from "../state/frames/frames.ts";
import { keyOf, knowsLayers, layerFrame, layersOf, pathTo } from "../state/frames/layers.ts";
import { selected } from "../state/frames/selection.ts";
import { source } from "../state/link/source.ts";
import { Pages } from "./Pages.tsx";
import { rowsOf, type RowData } from "./rows.ts";
import { Search } from "./Search.tsx";
import { Tree } from "./Tree.tsx";

export function Layers() {
  let focusTree: ((firstMatch?: boolean) => void) | undefined;
  const frame = () => frames.find((candidate) => candidate.id === layerFrame());
  const layers = createMemo(() => {
    const id = layerFrame();

    return id ? layersOf(id) : [];
  });

  const isLoading = () => {
    const id = layerFrame();

    return source === "live" && id !== undefined && !knowsLayers(id);
  };

  const [search, setSearch] = createSignal("");
  const isSearching = () => search().trim() !== "";
  const [closed, setClosed] = createSignal(new Set<string>());
  const isOpen = (key: string) => isSearching() || !closed().has(key);

  function toggle(key: string) {
    if (isSearching()) return;

    setClosed((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  const rows = createMemo<RowData[]>((before = []) => rowsOf(layers(), isOpen, before, search()));
  const matches = createMemo(() => rows().filter((row) => row.matches).length);

  createEffect(
    () => [selected(), layers()] as const,
    ([target, tree]) => {
      if (!target || isSearching()) return;

      const above = pathTo(tree, target)
        .slice(0, -1)
        .map((layer) => keyOf(layer.target));
      setClosed((now) => {
        if (!above.some((key) => now.has(key))) return now;

        const next = new Set(now);
        for (const key of above) next.delete(key);
        return next;
      });
    },
  );

  return (
    <div data-layers class="flex h-full flex-col">
      <Pages />

      <Show when={frame()}>
        {(shown) => (
          <p class="shrink-0 px-3 py-2 text-small text-muted">
            <span class="font-mono">{shown().path}</span> at {shown().width} px
          </p>
        )}
      </Show>

      <Search
        value={search()}
        matches={matches()}
        onInput={setSearch}
        onEnter={(first) => focusTree?.(first)}
      />

      <Show
        when={rows().length > 0}
        fallback={
          <Show when={!isSearching()}>
            <Hint class="py-2">
              {isLoading() ? "Loading the page…" : "This page has no marked elements."}
            </Hint>
          </Show>
        }
      >
        <Tree
          rows={rows()}
          isSearching={isSearching()}
          isOpen={isOpen}
          onToggle={toggle}
          ref={(focus) => {
            focusTree = focus;
          }}
        />
      </Show>
    </div>
  );
}
