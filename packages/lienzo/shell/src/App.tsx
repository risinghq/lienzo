import { Canvas } from "./canvas/Canvas.tsx";
import { Overlay } from "./canvas/Overlay.tsx";
import { Inspector } from "./inspector/Inspector.tsx";
import { Notice } from "./notice/Notice.tsx";
import { Side } from "./side/Side.tsx";
import { Tools } from "./tools/Tools.tsx";

// The canvas fills the window, and the panels float over it.
export function App() {
  return (
    <>
      <Canvas />
      <Overlay />

      <Side />
      <Inspector />
      <Tools />
      <Notice />
    </>
  );
}
