import { createSignal, For } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Changes } from "../changes/Changes.tsx";
import { Flow } from "../flow/Flow.tsx";
import { Layers } from "../layers/Layers.tsx";
import { stories } from "../state/stories.ts";
import { Stories } from "../stories/Stories.tsx";
import { Tokens } from "../tokens/Tokens.tsx";

const PANELS = {
  layers: { label: "Layers", view: Layers },
  tokens: { label: "Tokens", view: Tokens },
  stories: { label: "Stories", view: Stories },
  flow: { label: "Flow", view: Flow },
  changes: { label: "Changes", view: Changes },
} as const;

type PanelId = keyof typeof PANELS;

export function Side() {
  const [shown, setShown] = createSignal<PanelId>("layers");
  const tabs = () =>
    (Object.keys(PANELS) as PanelId[]).filter((id) => id !== "stories" || stories().length > 0);

  return (
    <aside class="z-20 flex w-64 shrink-0 flex-col border-r border-line bg-panel">
      <div role="tablist" class="flex flex-wrap border-b border-line px-1 py-1.5">
        <For each={tabs()}>
          {(id) => (
            <button
              type="button"
              role="tab"
              aria-selected={shown() === id}
              class="rounded px-2 py-1 hover:bg-line"
              classList={{ "font-semibold": shown() === id }}
              onClick={() => setShown(id)}
            >
              {PANELS[id].label}
            </button>
          )}
        </For>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto">
        <Dynamic component={PANELS[shown()].view} />
      </div>
    </aside>
  );
}
