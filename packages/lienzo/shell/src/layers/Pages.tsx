import { createEffect, createMemo, For, Show } from "solid-js";
import { frames } from "../state/frames/frames.ts";
import { knowsLayers, layerFrame } from "../state/frames/layers.ts";
import { openPage } from "../state/frames/open-page.ts";
import { findPages, frameOn, sitePages } from "../state/frames/pages.ts";
import { stories } from "../state/frames/stories.ts";

// The pages of the site, to go from one to another.
export function Pages() {
  const list = createMemo(sitePages, {
    equals: (one, other) => one.join("\n") === other.join("\n"),
  });
  const current = () => frames.find(({ id }) => id === layerFrame());

  // A page tells what it links to once it is drawn.
  createEffect(
    () => {
      const id = layerFrame();
      return id !== undefined && knowsLayers(id) ? id : undefined;
    },
    () => findPages(),
  );

  return (
    <Show when={stories().length === 0 && list().length > 0}>
      <nav aria-label="Pages" class="shrink-0 border-b border-line pb-2" data-pages>
        <h2 class="px-3 pb-1 text-small font-medium text-muted">Pages</h2>

        <ul class="max-h-44 overflow-y-auto px-1.5">
          <For each={list()}>
            {(page) => {
              const isOpen = () => frameOn(page) !== undefined;
              const isCurrent = () => isOpen() && frameOn(page)?.path === current()?.path;

              return (
                <li>
                  <button
                    type="button"
                    aria-current={isCurrent() ? "page" : undefined}
                    title={isOpen() ? `Go to ${page}` : `Open ${page} in a new frame`}
                    class="flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-left hover:bg-raised aria-[current=page]:bg-accent/15 aria-[current=page]:font-medium aria-[current=page]:text-accent-ink"
                    onClick={() => void openPage(page)}
                  >
                    <span class="min-w-0 flex-1 truncate font-mono text-small">{page}</span>
                    <Show when={!isOpen()}>
                      <span class="text-small text-muted">Open</span>
                    </Show>
                  </button>
                </li>
              );
            }}
          </For>
        </ul>
      </nav>
    </Show>
  );
}
