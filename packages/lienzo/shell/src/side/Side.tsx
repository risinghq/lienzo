import { For, type Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Changes } from "../changes/Changes.tsx";
import { Flow } from "../flow/Flow.tsx";
import { Insert } from "../insert/Insert.tsx";
import { Layers } from "../layers/Layers.tsx";
import { Notes } from "../notes/Notes.tsx";
import { unresolved } from "../state/notes.ts";
import { panel, setPanel, type PanelId } from "../state/panel.ts";
import { stories } from "../state/stories.ts";
import { Stories } from "../stories/Stories.tsx";
import { Tokens } from "../tokens/Tokens.tsx";

const PANELS: Record<PanelId, { label: string; view: Component }> = {
  layers: { label: "Layers", view: Layers },
  insert: { label: "Insert", view: Insert },
  tokens: { label: "Tokens", view: Tokens },
  stories: { label: "Stories", view: Stories },
  flow: { label: "Flow", view: Flow },
  notes: { label: "Notes", view: Notes },
  changes: { label: "Changes", view: Changes },
};

function labelOf(id: PanelId): string {
  const { label } = PANELS[id];
  const count = id === "notes" ? unresolved().length : 0;

  return count > 0 ? `${label} ${count}` : label;
}

export function Side() {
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
              aria-selected={panel() === id}
              class="rounded px-2 py-1 hover:bg-line"
              classList={{ "font-semibold": panel() === id }}
              onClick={() => setPanel(id)}
            >
              {labelOf(id)}
            </button>
          )}
        </For>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto">
        <Dynamic component={PANELS[panel()].view} />
      </div>
    </aside>
  );
}
