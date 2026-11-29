import { createSignal, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Canvas } from "./canvas/Canvas.tsx";
import { Changes } from "./changes/Changes.tsx";
import { Flow } from "./flow/Flow.tsx";
import { Layers } from "./layers/Layers.tsx";
import { Overlay } from "./canvas/Overlay.tsx";
import { Inspector } from "./inspector/Inspector.tsx";
import { notice, stepBack } from "./state/edits.ts";
import { stories } from "./state/stories.ts";
import { Stories } from "./stories/Stories.tsx";
import { Tokens } from "./tokens/Tokens.tsx";
import { Toolbar } from "./toolbar/Toolbar.tsx";

// The clipboard needs a secure page, which an http address other than
// localhost is not. There the text shows, to be selected by hand.
function Handoff(props: { text: string }) {
  const [copied, setCopied] = createSignal<"yes" | "no">();
  const copy = () =>
    navigator.clipboard.writeText(props.text).then(
      () => setCopied("yes"),
      () => setCopied("no"),
    );

  return (
    <>
      <button
        class="mt-2 block rounded bg-ground/15 px-2 py-1 hover:bg-ground/25"
        onClick={() => void copy()}
      >
        {copied() === "yes" ? "Copiado" : "Copiar para un agente"}
      </button>
      <Show when={copied() === "no"}>
        <pre data-handoff class="mt-2 whitespace-pre-wrap select-text">
          {props.text}
        </pre>
      </Show>
    </>
  );
}

function Notice() {
  return (
    <Show when={notice()}>
      {(shown) => (
        <div
          role="status"
          class="fixed bottom-4 left-1/2 z-30 max-w-xl -translate-x-1/2 rounded bg-ink px-3 py-2 text-ground"
        >
          {shown().text}
          <Show when={shown().undoable}>
            <button
              class="ml-3 rounded bg-ground/15 px-2 py-0.5 hover:bg-ground/25"
              onClick={() => void stepBack()}
            >
              Recuperar
            </button>
          </Show>
          <Show when={shown().handoff} keyed>
            {(text) => <Handoff text={text} />}
          </Show>
        </div>
      )}
    </Show>
  );
}

const PANELS = {
  Capas: Layers,
  Tokens,
  Historias: Stories,
  Flujo: Flow,
  Cambios: Changes,
} as const;

type Panel = keyof typeof PANELS;

// The left panel: the page's layers, the project's tokens, the args of the
// stories on the canvas or the changes to commit, one at a time. A project
// without Storybook has no stories tab.
function Side() {
  const [shown, setShown] = createSignal<Panel>("Capas");
  const tabs = () =>
    (Object.keys(PANELS) as Panel[]).filter((name) => name !== "Historias" || stories().length > 0);

  return (
    <aside class="z-20 flex w-64 shrink-0 flex-col border-r border-line bg-panel">
      <div role="tablist" class="flex gap-1 border-b border-line px-2 py-1.5">
        <For each={tabs()}>
          {(name) => (
            <button
              role="tab"
              aria-selected={shown() === name}
              class="rounded px-2 py-1 hover:bg-line"
              classList={{ "font-semibold": shown() === name }}
              onClick={() => setShown(name)}
            >
              {name}
            </button>
          )}
        </For>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto">
        <Dynamic component={PANELS[shown()]} />
      </div>
    </aside>
  );
}

export function App() {
  return (
    <div class="flex h-full flex-col">
      <Toolbar />

      <div class="flex min-h-0 flex-1">
        <Side />
        <Canvas />
        <Inspector />
      </div>

      <Overlay />
      <Notice />
    </div>
  );
}
