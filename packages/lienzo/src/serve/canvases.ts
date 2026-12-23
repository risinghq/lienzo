import type { ServerResponse } from "node:http";
import {
  AGENT_EDITED,
  AGENTS_LISTENING,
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
  const listening = new Map<ServerResponse, string>();
  const waiting = new Map<string, (result: Result) => void>();

  function stream(response: ServerResponse) {
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    response.write(": open\n\n");
  }

  const listeners = () =>
    `event: ${AGENTS_LISTENING}\ndata: ${JSON.stringify([...new Set(listening.values())])}\n\n`;

  function connect(response: ServerResponse) {
    stream(response);
    response.write(listeners());
    open.add(response);
    response.on("close", () => open.delete(response));
  }

  function announce() {
    for (const canvas of open) canvas.write(listeners());
  }

  // An agent that waits for notes. It hears of changes as a canvas does, but
  // holds no selection, so no question goes to it.
  function attend(response: ServerResponse, agent: string) {
    stream(response);
    listening.set(response, agent);
    announce();
    response.on("close", () => {
      listening.delete(response);
      announce();
    });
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

  // Tells every listener that a file it read changed, so it reads it again.
  function changed() {
    for (const one of [...open, ...listening.keys()])
      one.write(`event: ${FILES_CHANGED}\ndata:\n\n`);
  }

  function edited(edit: AgentEdit) {
    const event = `event: ${AGENT_EDITED}\ndata: ${JSON.stringify(edit)}\n\n`;
    for (const canvas of open) canvas.write(event);
  }

  return { connect, attend, ask, answer, changed, edited };
}
