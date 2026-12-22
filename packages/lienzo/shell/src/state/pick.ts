import { ask } from "./bridge.ts";
import { documents } from "./frames.ts";
import { select } from "./selection.ts";

type Click = Pick<MouseEvent, "clientX" | "clientY" | "shiftKey">;

export async function selectAt(frame: string, { clientX, clientY, shiftKey }: Click) {
  const iframe = documents.get(frame);
  if (!iframe) return;

  const outer = iframe.getBoundingClientRect();
  const scale = outer.width / iframe.offsetWidth;
  const point = { x: (clientX - outer.x) / scale, y: (clientY - outer.y) / scale };
  const ref = await ask(frame, "nodeAt", point).catch(() => null);

  select(ref ? { frame, ...ref } : undefined, shiftKey);
}
