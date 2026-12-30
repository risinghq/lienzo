import { Show } from "solid-js";
import { Canvas } from "./canvas/Canvas.tsx";
import { ContextMenu } from "./canvas/ContextMenu.tsx";
import { Overlay } from "./canvas/Overlay.tsx";
import { Inspector } from "./inspector/Inspector.tsx";
import { Notice } from "./notice/Notice.tsx";
import { Tooltips } from "./parts/Tooltip.tsx";
import { Side } from "./side/Side.tsx";
import { isBare } from "./state/panel.ts";
import { isInPast } from "./state/steps.ts";
import { Palette } from "./tools/Palette.tsx";
import { Tools } from "./tools/Tools.tsx";

// The canvas fills the window, and the panels float over it.
export function App() {
  return (
    <>
      <Canvas />
      {/* What it marks is where things are now, not in the past. */}
      <Show when={!isInPast()}>
        <Overlay />
      </Show>

      {/* Put away and not taken out, so what is typed in a panel stays. */}
      <div class={isBare() ? "hidden" : "contents"}>
        <Side />
        <Inspector />
        <Tools />
      </div>
      <Notice />
      <Palette />
      <ContextMenu />
      <Tooltips />
    </>
  );
}
