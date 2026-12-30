import type { FoundPlace, NotePage, ProjectInfo, Result, SeenPlace } from "../../src/protocol.ts";
import { request } from "./server.ts";

type Params = Record<string, string>;
type Waiting = { name: string; params: Params; answered: PromiseWithResolvers<Result> };

// Every route a lienzo server answers, and the JSON body its POST carries.
// The playground's server keys its handlers to these names, so a route it
// lacks fails its typecheck rather than answering a refusal.
export type RouteBody = {
  project: never;
  role: never;
  run: { name: string; params: Params };
  read: { name: string; params: Params }[];
  undo: { canvas: string };
  redo: { canvas: string };
  "canvas-step": { canvas: string; before: string; after: string };
  places: SeenPlace[];
  answer: { id: string; result: Result };
  expect: NotePage;
  "frame-picture": { frame: string };
  agents: object;
  "agents/start": { name: string };
  "agents/stop": object;
  image: never;
  file: never;
};

let waiting: Waiting[] = [];

// lienzo answers in JSON. The edge in front of a shared canvas refuses in
// text, such as a viewer's command, and that text is the reason.
async function send<T>(route: string, body: BodyInit): Promise<T | (Result & { ok: false })> {
  const reply = await request(route, { method: "POST", body });
  if (reply.headers.get("content-type")?.startsWith("application/json")) {
    return (await reply.json()) as T;
  }

  return { ok: false, reason: await reply.text() };
}

const post = <T = Result>(route: string, body: unknown) => send<T>(route, JSON.stringify(body));

// Keeps an image for a message to an agent. The answer's data has its name.
export const uploadImage = (image: Blob) => send<Result>("image", image);

// Keeps a PDF or a text the same way.
export const uploadFile = (file: File) =>
  send<Result>(`file?name=${encodeURIComponent(file.name)}`, file);

// Says that a person is writing a note on a page, so that lienzo can have the
// page ready for the agent. The note does without it.
export function expect(page: NotePage) {
  void request("expect", { method: "POST", body: JSON.stringify(page) }).catch(() => {});
}

export function run(name: string, params: Params): Promise<Result> {
  return post("run", { name, params });
}

async function sendReads() {
  const sent = waiting;
  waiting = [];

  try {
    const calls = sent.map(({ name, params }) => ({ name, params }));
    const results = await post<Result[]>("read", calls);
    sent.forEach(({ answered }, at) =>
      answered.resolve(Array.isArray(results) ? results[at]! : results),
    );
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

// Where the elements a canvas saw are now, or undefined when the server or the
// edge in front of it does not tell.
export async function places(asked: SeenPlace[]): Promise<FoundPlace[] | undefined> {
  const found = await post<FoundPlace[]>("places", asked);

  return Array.isArray(found) ? found : undefined;
}

// The agents that can start on the developer's machine, by name, or undefined
// for someone who may not start one.
export async function startable(): Promise<string[] | undefined> {
  const result = await post("agents", {}).catch(() => undefined);

  return result?.ok ? (result.data as string[]) : undefined;
}

export const start = (name: string) => post("agents/start", { name });

export const stop = () => post("agents/stop", {});

export function undo(canvas: string) {
  return post("undo", { canvas });
}

export function redo(canvas: string) {
  return post("redo", { canvas });
}

export const recordCanvas = (canvas: string, before: string, after: string) =>
  post("canvas-step", { canvas, before, after });

export async function project(): Promise<ProjectInfo> {
  const reply = await request("project");

  return (await reply.json()) as ProjectInfo;
}
