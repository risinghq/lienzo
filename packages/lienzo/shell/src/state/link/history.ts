import type { Result } from "../../../../src/protocol.ts";
import { recordCanvas, redo, undo } from "../../api.ts";
import { showRefusal } from "./notice.ts";
import { queue } from "../lib/queue.ts";
import { source } from "./source.ts";

const KEY = "lienzo.canvas";
// The frames live in localStorage, so their canvas does too: reopened, the
// canvas still reaches the steps the server kept for it.
const canvas = localStorage.getItem(KEY) ?? crypto.randomUUID();
localStorage.setItem(KEY, canvas);

export const inOrder = queue();
const done: { before: string; after: string }[] = [];
const undone: { before: string; after: string }[] = [];

export function recordFrames(before: string, after: string) {
  if (source === "snapshot") {
    done.push({ before, after });
    undone.length = 0;
    return;
  }

  void inOrder(() => recordCanvas(canvas, before, after))
    .then((result) => {
      if (!result.ok) showRefusal(result.reason);
    })
    .catch(() => showRefusal("Could not save the undo step. Check the connection."));
}

export function step(direction: "undo" | "redo"): Promise<Result> {
  if (source === "live") return direction === "undo" ? undo(canvas) : redo(canvas);

  const from = direction === "undo" ? done : undone;
  const to = direction === "undo" ? undone : done;
  const edit = from.pop();
  if (!edit) return Promise.resolve({ ok: false, reason: `nothing to ${direction}` });

  to.push(edit);
  return Promise.resolve({
    ok: true,
    changed: [],
    data: {
      canvasState: direction === "undo" ? edit.before : edit.after,
      canvasFrom: direction === "undo" ? edit.after : edit.before,
    },
  });
}
