import type { Ref } from "../../../../src/bridge/protocol.ts";
import { ask } from "./bridge.ts";
import { fitElement } from "./view.ts";

// An element can be out of view in its page, and its page out of view on the
// canvas. A page that still starts answers once it is drawn.
export async function reveal(frame: string, { at, index }: Ref) {
  const box = await ask(frame, "reveal", { ref: { at, index } }).catch(() => null);
  if (box) fitElement(frame, box);
}
