import { Show } from "solid-js";
import { Canvas } from "./canvas/Canvas.tsx";
import { ContextMenu } from "./canvas/ContextMenu.tsx";
import { GuideLines } from "./canvas/GuideLines.tsx";
import { Overlay } from "./canvas/Overlay.tsx";
import { People } from "./canvas/People.tsx";
import { Rulers } from "./canvas/Rulers.tsx";
import { DesignSystem } from "./design/DesignSystem.tsx";
import { Inspector } from "./inspector/Inspector.tsx";
import { Notice } from "./notice/Notice.tsx";
import { Side } from "./side/Side.tsx";
import { isBare } from "./state/frames/panel.ts";
import { hasRulers, RULER } from "./state/frames/rulers.ts";
import { isInPast } from "./state/features/steps.ts";
import { Palette } from "./tools/Palette.tsx";
import { Tools } from "./tools/Tools.tsx";

// The canvas fills the window, and the panels float over it.
export function App() {
  return (
    <>
      <Canvas />
      <Show when={hasRulers()}>
        <GuideLines />
        <Rulers />
      </Show>
      {/* What it marks is where things are now, not in the past. */}
      <Show when={!isInPast()}>
        <Overlay />
        <People />
      </Show>

      {/* Put away and not taken out, so what is typed in a panel stays. */}
      <div
        class={isBare() ? "hidden" : "contents"}
        style={{ "--ruler": hasRulers() ? `${RULER}px` : "0px" }}
      >
        <Side />
        <Inspector />
        <Tools />
      </div>
      <Notice />
      <DesignSystem />
      <Palette />
      <ContextMenu />
    </>
  );
}
