import { Show } from "solid-js";
import { Canvas } from "./canvas/Canvas.tsx";
import { Overlay } from "./canvas/Overlay.tsx";
import { Inspector } from "./inspector/Inspector.tsx";
import { notice } from "./state/edits.ts";
import { Tokens } from "./tokens/Tokens.tsx";
import { Toolbar } from "./toolbar/Toolbar.tsx";

function Notice() {
  return (
    <Show when={notice()}>
      {(text) => (
        <div
          role="status"
          class="fixed bottom-4 left-1/2 z-30 max-w-xl -translate-x-1/2 rounded bg-ink px-3 py-2 text-white"
        >
          {text()}
        </div>
      )}
    </Show>
  );
}

export function App() {
  return (
    <div class="flex h-full flex-col">
      <Toolbar />

      <div class="flex min-h-0 flex-1">
        <Tokens />
        <Canvas />
        <Inspector />
      </div>

      <Overlay />
      <Notice />
    </div>
  );
}
