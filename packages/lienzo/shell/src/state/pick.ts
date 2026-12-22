import { ask } from "./bridge.ts";
import { documents } from "./frames.ts";
import { setSelected } from "./selection.ts";

export async function selectAt(frame: string, clientX: number, clientY: number) {
  const iframe = documents.get(frame);
  if (!iframe) return;

  const outer = iframe.getBoundingClientRect();
  const scale = outer.width / iframe.offsetWidth;
  const point = { x: (clientX - outer.x) / scale, y: (clientY - outer.y) / scale };
  const ref = await ask(frame, "nodeAt", point).catch(() => null);

  setSelected(ref ? { frame, ...ref } : undefined);
}
