import {
  BookOpen,
  GitCompare,
  RotateCcwClock as HistoryIcon,
  Layers as LayersIcon,
  MessageSquare,
  PanelLeft,
  Route,
  SquarePlus,
  SwatchBook,
  TriangleAlert,
} from "lucide";
import { For, Show, type Component } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { Changes } from "../changes/Changes.tsx";
import { Flow } from "../flow/Flow.tsx";
import { History } from "../history/History.tsx";
import { Insert } from "../insert/Insert.tsx";
import { Layers } from "../layers/Layers.tsx";
import { Notes } from "../notes/Notes.tsx";
import { Icon, type IconNode } from "../parts/Icon.tsx";
import { IconButton } from "../parts/IconButton.tsx";
import { TipButton } from "../parts/Tooltip.tsx";
import { People } from "./People.tsx";
import mark from "../parts/mark.svg";
import { unresolved } from "../state/notes.ts";
import { isOpen, panel, setIsOpen, setPanel, type PanelId } from "../state/panel.ts";
import { info } from "../state/project.ts";
import { Problems } from "../problems/Problems.tsx";
import { problems } from "../state/problems.ts";
import { inSession, isHosted, source } from "../state/source.ts";
import { stories } from "../state/stories.ts";
import { Stories } from "../stories/Stories.tsx";
import { Tokens } from "../tokens/Tokens.tsx";

const PANELS: Record<PanelId, { label: string; icon: IconNode; view: Component }> = {
  layers: { label: "Layers", icon: LayersIcon, view: Layers },
  insert: { label: "Insert", icon: SquarePlus, view: Insert },
  tokens: { label: "Tokens", icon: SwatchBook, view: Tokens },
  stories: { label: "Stories", icon: BookOpen, view: Stories },
  flow: { label: "Flow", icon: Route, view: Flow },
  notes: { label: "Notes", icon: MessageSquare, view: Notes },
  changes: { label: "Changes", icon: GitCompare, view: Changes },
  history: { label: "History", icon: HistoryIcon, view: History },
  problems: { label: "Problems", icon: TriangleAlert, view: Problems },
};

function Tab(props: { id: PanelId }) {
  const part = () => PANELS[props.id];
  const waiting = () => {
    if (props.id === "notes") return unresolved().length;

    return props.id === "problems" ? problems().length : 0;
  };

  return (
    <TipButton
      role="tab"
      aria-selected={isOpen() && panel() === props.id ? "true" : "false"}
      aria-label={waiting() > 0 ? `${part().label}, ${waiting()} open` : part().label}
      tip={{ text: part().label, isName: true }}
      class="relative grid h-7 max-w-9 flex-1 place-items-center rounded-md text-muted hover:text-ink aria-selected:bg-raised aria-selected:text-ink"
      onClick={() => setPanel(props.id)}
    >
      <Icon icon={part().icon} size={15} />

      <Show when={waiting() > 0}>
        <span
          class={[
            "absolute -top-1 right-0 grid h-3.5 min-w-3.5 place-items-center rounded-full px-1 text-[10px] leading-none font-medium",
            props.id === "problems" ? "bg-removed text-panel" : "bg-agent text-on-accent",
          ]}
        >
          {waiting()}
        </span>
      </Show>
    </TipButton>
  );
}

export function Side() {
  const isOffered = (id: PanelId) => {
    if (id === "stories") return stories().length > 0;
    // A viewer sees the page as it is now, and no source.
    if (id === "history") return source === "live";
    // It stays while it is open, so that clearing the list does not take it away.
    if (id === "problems") {
      return source === "live" && (isHosted || problems().length > 0 || panel() === id);
    }

    return true;
  };
  const tabs = () => (Object.keys(PANELS) as PanelId[]).filter(isOffered);

  // A line of a diff needs more room than a name in a tree. The tabs keep their
  // places when the panel widens, so the pointer stays over the one it pressed.
  return (
    <aside
      aria-label="Project"
      class={[
        "card fixed top-[calc(0.75rem+var(--ruler))] left-[calc(0.75rem+var(--ruler))] z-20 flex w-64 max-w-[calc(100vw-1.5rem)] flex-col has-[[data-change]]:w-[26rem]",
        { "bottom-3": isOpen(), "max-md:top-15": inSession },
      ]}
    >
      <div class="flex h-11 shrink-0 items-center gap-2 pr-2 pl-3">
        <img src={mark} alt="lienzo" class="size-4" />
        <span class="min-w-0 flex-1 truncate font-medium">{info()?.name}</span>
        <People />
        <IconButton
          icon={PanelLeft}
          label={isOpen() ? "Hide the panel" : "Show the panel"}
          aria-expanded={isOpen() ? "true" : "false"}
          onClick={() => setIsOpen((open) => !open)}
        />
      </div>

      <div
        role="tablist"
        aria-label="Panels"
        class="flex max-w-64 shrink-0 justify-between px-2 pb-2"
      >
        <For each={tabs()}>{(id) => <Tab id={id} />}</For>
      </div>

      <Show when={isOpen()}>
        <h1 class="shrink-0 border-t border-line px-3 pt-2.5 pb-1.5 font-medium">
          {PANELS[panel()].label}
        </h1>

        <div class="min-h-0 flex-1 overflow-y-auto pb-2">
          <Dynamic component={PANELS[panel()].view} />
        </div>
      </Show>
    </aside>
  );
}
