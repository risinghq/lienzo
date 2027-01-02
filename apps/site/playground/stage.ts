// A scene's pages without the canvas around them, for a screen too small for
// its panels.
import "./storage.ts";
import type { SavedFrame } from "../../../packages/lienzo/shell/src/state/frames/frames.ts";
import { announce } from "./api.ts";
import { sceneOf } from "./scenes.ts";
import { pageAt } from "./server/server.ts";

const GAP = 12;

function addressOf({ path, shows }: SavedFrame) {
  const address = pageAt(path);

  return shows ? address.replace("#", `?shows=${shows.variation}:${shows.version}#`) : address;
}

function draw(shown: SavedFrame) {
  const slot = document.createElement("div");
  const frame = document.createElement("iframe");

  slot.className = "slot";
  frame.title = `${shown.path} at ${shown.width} px`;
  frame.src = addressOf(shown);
  frame.width = String(shown.width);
  frame.height = String(shown.height);
  slot.append(frame);
  document.body.append(slot);

  return (scale: number) => {
    slot.style.width = `${shown.width * scale}px`;
    slot.style.height = `${shown.height * scale}px`;
    frame.style.transform = `scale(${scale})`;
  };
}

const scene = sceneOf(location.href);
const frames = scene.small ?? scene.frames;

await scene.prepare?.();
announce();

const scaled = frames.map(draw);
const across = frames.reduce((sum, { width }) => sum + width, 0);

function fit() {
  const scale = (innerWidth - GAP * (frames.length - 1)) / across;

  for (const set of scaled) set(scale);
}

document.body.style.setProperty("--gap", `${GAP}px`);
fit();
window.addEventListener("resize", fit);
