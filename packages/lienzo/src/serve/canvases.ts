import type { ServerResponse } from "node:http";
import {
  AGENT_EDITED,
  FILES_CHANGED,
  type AgentEdit,
  type Question,
  type Result,
} from "../protocol.ts";

// How long a question waits for the canvas, which answers from state it holds.
const PATIENCE = 5_000;

// The canvases open on one dev server, each holding an event stream, and the
// questions the server has asked them. A command that needs what only the
// canvas knows, such as the selection, asks through here.
export function canvases() {
  const open = new Set<ServerResponse>();
  const waiting = new Map<string, (result: Result) => void>();

  function connect(response: ServerResponse) {
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    response.write(": open\n\n");
    open.add(response);
    response.on("close", () => open.delete(response));
  }

  // One canvas answers. Two would hold two selections, and the question would
  // have no single answer.
  function ask(name: Question["name"], about?: string): Promise<Result> {
    const [canvas, ...others] = open;
    if (!canvas) return Promise.resolve({ ok: false, reason: "no canvas is open" });
    if (others.length) {
      return Promise.resolve({
        ok: false,
        reason: `${open.size} canvases are open; close all but one`,
      });
    }

    const id = crypto.randomUUID();
    const answered = Promise.withResolvers<Result>();
    const late = setTimeout(() => {
      answered.resolve({
        ok: false,
        reason: `the canvas did not answer within ${PATIENCE / 1000}s`,
      });
    }, PATIENCE);

    waiting.set(id, answered.resolve);
    canvas.write(`data: ${JSON.stringify({ id, name, about } satisfies Question)}\n\n`);

    return answered.promise.finally(() => {
      clearTimeout(late);
      waiting.delete(id);
    });
  }

  function answer(id: string, result: Result) {
    waiting.get(id)?.(result);
  }

  // Tells every canvas that a file it shows changed, so it reads it again.
  function changed() {
    for (const canvas of open) canvas.write(`event: ${FILES_CHANGED}\ndata:\n\n`);
  }

  function edited(edit: AgentEdit) {
    const event = `event: ${AGENT_EDITED}\ndata: ${JSON.stringify(edit)}\n\n`;
    for (const canvas of open) canvas.write(event);
  }

  return { connect, ask, answer, changed, edited };
}
