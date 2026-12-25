import BookOpen from "lucide-solid/icons/book-open";
import GitCompare from "lucide-solid/icons/git-compare";
import LayersIcon from "lucide-solid/icons/layers";
import MessageSquare from "lucide-solid/icons/message-square";
import Route from "lucide-solid/icons/route";
import SquarePlus from "lucide-solid/icons/square-plus";
import SwatchBook from "lucide-solid/icons/swatch-book";
import { For, Show, type Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Changes } from "../changes/Changes.tsx";
import { Flow } from "../flow/Flow.tsx";
import { Insert } from "../insert/Insert.tsx";
import { Layers } from "../layers/Layers.tsx";
import { Notes } from "../notes/Notes.tsx";
import type { Icon } from "../parts/Icon.ts";
import { unresolved } from "../state/notes.ts";
import { panel, setPanel, type PanelId } from "../state/panel.ts";
import { stories } from "../state/stories.ts";
import { Stories } from "../stories/Stories.tsx";
import { Tokens } from "../tokens/Tokens.tsx";

const PANELS: Record<PanelId, { label: string; icon: Icon; view: Component }> = {
  layers: { label: "Layers", icon: LayersIcon, view: Layers },
  insert: { label: "Insert", icon: SquarePlus, view: Insert },
  tokens: { label: "Tokens", icon: SwatchBook, view: Tokens },
  stories: { label: "Stories", icon: BookOpen, view: Stories },
  flow: { label: "Flow", icon: Route, view: Flow },
  notes: { label: "Notes", icon: MessageSquare, view: Notes },
  changes: { label: "Changes", icon: GitCompare, view: Changes },
};

function Tab(props: { id: PanelId }) {
  const part = () => PANELS[props.id];
  const waiting = () => (props.id === "notes" ? unresolved().length : 0);

  return (
    <button
      type="button"
      role="tab"
      aria-selected={panel() === props.id}
      aria-label={waiting() > 0 ? `${part().label}, ${waiting()} open` : part().label}
      title={part().label}
      class="relative grid size-8 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink aria-selected:bg-raised aria-selected:text-accent-ink"
      onClick={() => setPanel(props.id)}
    >
      <Dynamic component={part().icon} size={17} stroke-width={1.75} />

      <Show when={waiting() > 0}>
        <span class="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-agent px-1 text-tag leading-none font-medium text-on-accent">
          {waiting()}
        </span>
      </Show>
    </button>
  );
}

export function Side() {
  const tabs = () =>
    (Object.keys(PANELS) as PanelId[]).filter((id) => id !== "stories" || stories().length > 0);

  return (
    <aside class="z-20 flex shrink-0 border-r border-line bg-panel">
      <div
        role="tablist"
        aria-orientation="vertical"
        class="flex w-11 flex-col items-center gap-1 border-r border-line py-2"
      >
        <For each={tabs()}>{(id) => <Tab id={id} />}</For>
      </div>

      <div class="flex w-64 min-w-0 flex-col">
        <h1 class="flex h-10 shrink-0 items-center px-3 font-semibold">{PANELS[panel()].label}</h1>

        <div class="min-h-0 flex-1 overflow-y-auto">
          <Dynamic component={PANELS[panel()].view} />
        </div>
      </div>
    </aside>
  );
}
