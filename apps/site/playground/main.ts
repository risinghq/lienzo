// The canvas itself, open on a project that lives in this page.
import "./storage.ts";
import { announce } from "./api.ts";
import { sceneOf } from "./scenes.ts";
import { locate } from "./server/server.ts";
import { shareWheel } from "./wheel.ts";

// What the folded side card covers of the top, with the names over the frames.
const CARD = 140;

// A scene is seen whole before it is read.
const LEAST_ZOOM = 0.3;

const scene = sceneOf(location.href);

await scene.prepare?.();
localStorage.setItem("lienzo.frames", JSON.stringify(scene.frames));
shareWheel(window);
announce();

const { setIsOpen, setPanel } =
  await import("../../../packages/lienzo/shell/src/state/frames/panel.ts");
const { setSelected } =
  await import("../../../packages/lienzo/shell/src/state/frames/selection.ts");
const { fitFrames } = await import("../../../packages/lienzo/shell/src/state/frames/view.ts");

if (scene.panel) setPanel(scene.panel);
if (scene.folded) setIsOpen(false);

// The canvas reads its frames as it starts.
await import("../../../packages/lienzo/shell/src/main.tsx");

const underCard = { left: 0, top: CARD, width: innerWidth, height: innerHeight - CARD };
fitFrames(
  scene.frames.map(({ id }) => id),
  LEAST_ZOOM,
  scene.folded ? underCard : undefined,
);

if (scene.selects) {
  const { frame, file, text } = scene.selects;
  setSelected({ frame, at: locate(file, text), index: 0 });
}
