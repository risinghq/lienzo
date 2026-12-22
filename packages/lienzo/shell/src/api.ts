import { API, type ProjectInfo, type Result } from "../../src/protocol.ts";

type Params = Record<string, string>;
type Waiting = { name: string; params: Params; answered: PromiseWithResolvers<Result> };

let waiting: Waiting[] = [];

async function post<T = Result>(route: string, body: unknown): Promise<T> {
  const reply = await fetch(API + route, { method: "POST", body: JSON.stringify(body) });

  return (await reply.json()) as T;
}

export function run(name: string, params: Params) {
  return post("run", { name, params });
}

async function sendReads() {
  const sent = waiting;
  waiting = [];

  try {
    const calls = sent.map(({ name, params }) => ({ name, params }));
    const results = await post<Result[]>("read", calls);
    sent.forEach(({ answered }, at) => answered.resolve(results[at]!));
  } catch (error) {
    for (const { answered } of sent) answered.reject(error);
  }
}

// Runs a command that only reads. The reads of one tick go in one request: a
// shared canvas is a relay away, and each request pays for the whole way.
export function read(name: string, params: Params): Promise<Result> {
  if (waiting.length === 0) queueMicrotask(() => void sendReads());

  const answered = Promise.withResolvers<Result>();
  waiting.push({ name, params, answered });

  return answered.promise;
}

export function undo() {
  return post("undo", {});
}

export function redo() {
  return post("redo", {});
}

export async function project(): Promise<ProjectInfo> {
  const reply = await fetch(`${API}project`);

  return (await reply.json()) as ProjectInfo;
}
