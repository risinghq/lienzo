import type { Finding, ReviewData } from "../../../../src/bridge/protocol.ts";
import type { Result } from "../../../../src/protocol.ts";
import { createAnswer } from "../lib/answer.ts";
import { ask } from "../frames/bridge.ts";
import { frames } from "../frames/frames.ts";
import { layerFrame, pageChanges } from "../frames/layers.ts";
import { isOpen, panel } from "../frames/panel.ts";

export type Review = { frame: string; findings: Finding[] };

const isLooking = () => isOpen() && panel() === "problems";

// What the page being worked on gets almost right, measured again each time it
// changes. A page is measured only while a person looks at the list.
export const review = createAnswer((): Promise<Review> | undefined => {
  pageChanges();
  const frame = layerFrame();
  if (!frame || !isLooking()) return undefined;

  return ask(frame, "review", {}).then((findings) => ({ frame, findings }));
});

// The same for an agent, which names the frame.
export async function reviewFrame(id: string): Promise<Result> {
  if (!frames.some((frame) => frame.id === id)) {
    return { ok: false, reason: `the canvas has no frame "${id}"` };
  }

  const data: ReviewData = (await ask(id, "review", {})).map(({ ref, ...told }) => ({
    ...ref,
    ...told,
  }));

  return { ok: true, changed: [], data };
}
