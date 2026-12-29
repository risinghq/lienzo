import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Hint } from "../parts/Hint.tsx";
import { frames } from "../state/frames.ts";
import { keyOf, layerFrame, layersOf, pathTo } from "../state/layers.ts";
import { selected } from "../state/selection.ts";
import { dragged } from "./drag.ts";
import { Row, ROW_HEIGHT } from "./Row.tsx";
import { rowsOf, type RowData } from "./rows.ts";
import { createViewport } from "./viewport.ts";

export function Layers() {
  const frame = () => frames.find((candidate) => candidate.id === layerFrame());
  const layers = createMemo(() => {
    const id = layerFrame();

    return id ? layersOf(id) : [];
  });

  const [closed, setClosed] = createSignal(new Set<string>());
  const isOpen = (key: string) => !closed().has(key);

  function toggle(key: string) {
    setClosed((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  const rows = createMemo<RowData[]>((before) => rowsOf(layers(), isOpen, before), []);
  const indexes = createMemo(() => new Map(rows().map(({ key }, index) => [key, index])));
  const viewport = createViewport(ROW_HEIGHT);

  // A browser ends a drag whose row leaves the page, so that row stays mounted.
  const mounted = createMemo(() => {
    const near = rows().slice(viewport.first(), viewport.last());
    const held = dragged();

    return held && rows().includes(held) && !near.includes(held) ? [...near, held] : near;
  });

  createEffect(() => {
    const target = selected();
    if (!target) return;

    const above = pathTo(layers(), target)
      .slice(0, -1)
      .map((layer) => keyOf(layer.target));
    setClosed((now) => {
      if (!above.some((key) => now.has(key))) return now;

      const next = new Set(now);
      for (const key of above) next.delete(key);
      return next;
    });
  });

  // Once for each selection: a page that changes later leaves the scroll alone.
  createEffect((shown: string | undefined) => {
    const target = selected();
    const key = target && keyOf(target);
    const index = key === undefined ? undefined : indexes().get(key);
    if (index === undefined || key === shown) return key && shown;

    viewport.reveal(index);
    return key;
  });

  return (
    <div data-layers class="flex h-full flex-col">
      <Show when={frame()}>
        {(shown) => (
          <p class="shrink-0 px-3 pb-2 text-small text-muted">
            <span class="font-mono">{shown().path}</span> at {shown().width} px
          </p>
        )}
      </Show>

      <Show
        when={rows().length > 0}
        fallback={<Hint class="py-2">This page has no marked elements.</Hint>}
      >
        <div
          ref={viewport.attach}
          class="min-h-0 flex-1 overflow-y-auto"
          onScroll={viewport.scrolled}
        >
          <div
            role="tree"
            aria-label="Layers"
            aria-multiselectable="true"
            class="relative"
            style={{ height: `${rows().length * ROW_HEIGHT}px` }}
          >
            <For each={mounted()}>
              {(row) => (
                <Row
                  row={row}
                  index={indexes().get(row.key) ?? 0}
                  isOpen={isOpen(row.key)}
                  onToggle={() => toggle(row.key)}
                />
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
}
