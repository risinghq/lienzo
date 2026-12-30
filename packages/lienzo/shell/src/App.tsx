import { Canvas } from "./canvas/Canvas.tsx";
import { ContextMenu } from "./canvas/ContextMenu.tsx";
import { Overlay } from "./canvas/Overlay.tsx";
import { Inspector } from "./inspector/Inspector.tsx";
import { Notice } from "./notice/Notice.tsx";
import { Side } from "./side/Side.tsx";
import { isBare } from "./state/panel.ts";
import { Palette } from "./tools/Palette.tsx";
import { Tools } from "./tools/Tools.tsx";

// The canvas fills the window, and the panels float over it.
export function App() {
  return (
    <>
      <Canvas />
      <Overlay />

      {/* Put away and not taken out, so what is typed in a panel stays. */}
      <div class={isBare() ? "hidden" : "contents"}>
        <Side />
        <Inspector />
        <Tools />
      </div>
      <Notice />
      <Palette />
      <ContextMenu />
    </>
  );
}
