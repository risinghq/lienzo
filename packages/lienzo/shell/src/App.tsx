import { Canvas } from "./canvas/Canvas.tsx";
import { Overlay } from "./canvas/Overlay.tsx";
import { Inspector } from "./inspector/Inspector.tsx";
import { Notice } from "./notice/Notice.tsx";
import { Side } from "./side/Side.tsx";
import { Toolbar } from "./toolbar/Toolbar.tsx";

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
