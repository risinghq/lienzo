import type { ServerResponse } from "node:http";
import type { Holds } from "../project/holds.ts";
import {
  AGENTS_LISTENING,
  AGENTS_WORKING,
  FILES_CHANGED,
  type AgentWork,
  type Question,
  type Result,
} from "../protocol.ts";

// How long a question waits for the canvas, which answers from state it holds.
const PATIENCE = 5_000;

// Opens a stream of events, which the caller writes and the client ends.
export function streamTo(response: ServerResponse): ServerResponse {
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  response.write(": open\n\n");

  return response;
}

// The canvases open on one dev server, each holding an event stream, and the
// questions the server has asked them. A command that needs what only the
// canvas knows, such as the selection, asks through here. `runs` hears when an
// agent's work on a note begins and ends, and `left` which canvas closed, by the
// id it opened its stream with.
export function canvases(runs: Pick<Holds, "began" | "ended">, left: (id: string) => void) {
  const open = new Set<ServerResponse>();
  const named = new Map<string, ServerResponse>();
  const listening = new Map<ServerResponse, { agent: string; site: string }>();
  const working = new Map<number, AgentWork>();
  const waiting = new Map<string, (result: Result) => void>();

  function listeners() {
    const agents = new Set([...listening.values()].map(({ agent }) => agent));
    return `event: ${AGENTS_LISTENING}\ndata: ${JSON.stringify([...agents])}\n\n`;
  }

  // Where an agent that waits for notes reaches the site, which can differ from
  // where the person does.
  const siteOfAgent = () => listening.values().next().value?.site;

  const work = () => `event: ${AGENTS_WORKING}\ndata: ${JSON.stringify([...working.values()])}\n\n`;

  function connect(response: ServerResponse, id = "") {
    streamTo(response);
    response.write(listeners());
    response.write(work());
    open.add(response);
    if (id) named.set(id, response);
    response.on("close", () => {
      open.delete(response);
      // One that lost its stream may have opened the next already.
      if (named.get(id) !== response) return;
      named.delete(id);
      left(id);
    });
  }

  const isOpen = (id: string) => named.has(id);

  function tell(id: string, event: string, data: unknown) {
    named.get(id)?.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  function announce(event: string) {
    for (const canvas of open) canvas.write(event);
  }

  // An agent that waits for notes. It hears of changes as a canvas does, but
  // holds no selection, so no question goes to it.
  function attend(response: ServerResponse, agent: string, site: string) {
    streamTo(response);
    listening.set(response, { agent, site });
    announce(listeners());
    response.on("close", () => {
      listening.delete(response);
      announce(listeners());
      for (const one of working.values()) if (one.agent === agent) stops(one.note);
      announce(work());
    });
  }

  function stops(note: number) {
    working.delete(note);
    runs.ended(note);
  }

  // `doing` is empty once the agent stops.
  function works(one: AgentWork) {
    if (one.doing) {
      working.set(one.note, one);
      runs.began(one.note);
    } else stops(one.note);
    announce(work());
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

  function tellAll(event: string, data: unknown = null) {
    announce(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  return { connect, isOpen, tell, tellAll, attend, siteOfAgent, ask, answer, changed, works };
}
