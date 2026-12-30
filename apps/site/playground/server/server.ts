// lienzo's server for one canvas, in the canvas's own page. It takes the place
// of `shell/src/server.ts` and answers the same routes.
import "./globals.ts";
import { isBeside, isRead, run } from "../../../../packages/lienzo/src/commands/registry.ts";
import { warmDesign } from "../../../../packages/lienzo/src/project/design.ts";
import { history } from "../../../../packages/lienzo/src/project/history.ts";
import { holds } from "../../../../packages/lienzo/src/project/holds.ts";
import {
  loadProject,
  type Actor,
  type Change,
  type Project,
} from "../../../../packages/lienzo/src/project/project.ts";
import { serial } from "../../../../packages/lienzo/src/project/serial.ts";
import {
  FILES_CHANGED,
  type ProjectInfo,
  type Result,
  type SeenPlace,
} from "../../../../packages/lienzo/src/protocol.ts";
import type { RouteBody } from "../../../../packages/lienzo/shell/src/api.ts";
import { places } from "../../../../packages/lienzo/src/serve/places.ts";
import path from "path-browserify";
import { readText, watch, write } from "./files.ts";
import { ROOT } from "./project.ts";

// What the shell uses of an `EventSource`.
class Channel extends EventTarget {
  set onmessage(listener: (event: MessageEvent<string>) => void) {
    this.addEventListener("message", (event) => listener(event as MessageEvent<string>));
  }
}

type Called = { name: string; params: Record<string, string> };

const opened = await loadProject(ROOT);
const past = history(opened);
const channel = new Channel();
const project: Project = { ...opened, holds: holds(), session: past.session, ask };
const seen = places(project);
const queue = serial();

const waiting = new Map<string, (result: Result) => void>();

export const tell = (name: string, data?: unknown) =>
  channel.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data ?? null) }));

// Asks the canvas what only it knows, such as the selection.
function ask(name: string, about?: string): Promise<Result> {
  const id = crypto.randomUUID();
  const answered = Promise.withResolvers<Result>();

  waiting.set(id, answered.resolve);
  tell("message", { id, name, about });

  return answered.promise;
}

function answer({ id, result }: { id: string; result: Result }) {
  waiting.get(id)?.(result);
  waiting.delete(id);
}

export function call({ name, params }: Called, agent?: string): Promise<Result> {
  const by = agent === undefined ? "human" : "agent";
  const recording: Project = {
    ...project,
    by,
    agent,
    record: (changes: Change[], moved) => past.record(changes, moved, by),
  };
  const task = () => run(recording, name, params);

  return isBeside(name) ? task() : queue(task);
}

// An edit made with no command, as an agent's own tools make one.
export function writeAs(by: Actor, file: string, after: string) {
  const whole = path.join(ROOT, file);
  const before = readText(whole);

  write(whole, after);
  past.record([{ file, before, after }], undefined, by);
}

export function locate(file: string, text: string): string {
  const lines = readText(path.join(ROOT, file)).split("\n");
  const line = lines.findIndex((one) => one.includes(text));
  if (line < 0) throw new Error(`${file} does not hold ${text}`);

  return `${file}:${line + 1}:${lines[line]!.indexOf("<") + 1}`;
}

const readAll = (calls: Called[]) =>
  Promise.all(
    calls.map((called) =>
      isRead(called.name) ? call(called) : { ok: false as const, reason: "it does not only read" },
    ),
  );

const { name, classAttribute, tailwind } = opened;
const info: ProjectInfo = { name, classAttribute, tailwind, client: null };

const KEEPS_NO_FILES = {
  ok: false as const,
  reason: "The playground keeps no pictures or files. On your project, the agent gets them.",
};

const STARTS_NO_AGENT = {
  ok: false as const,
  reason: "The playground starts no agent. On your project, yours answers the notes.",
};

// Keyed to every route the shell posts: one that is missing fails typecheck
// here, not a person in the canvas.
const ROUTES: { [R in keyof RouteBody]: (body: RouteBody[R]) => unknown } = {
  project: () => info,
  role: () => ({ role: "editor" }),
  run: call,
  read: readAll,
  undo: ({ canvas }) => queue(() => past.undo(canvas)),
  redo: ({ canvas }) => queue(() => past.redo(canvas)),
  "canvas-step": ({ canvas, before, after }) =>
    queue(async () => past.recordCanvas(canvas, before, after)),
  places: (asked: SeenPlace[]) => seen.find(asked),
  answer,
  expect: () => null,
  "frame-picture": () => KEEPS_NO_FILES,
  agents: () => STARTS_NO_AGENT,
  "agents/start": () => STARTS_NO_AGENT,
  "agents/stop": () => STARTS_NO_AGENT,
  image: () => KEEPS_NO_FILES,
  file: () => KEEPS_NO_FILES,
};

export async function request(route: string, init?: RequestInit): Promise<Response> {
  const handler = ROUTES[route as keyof RouteBody];
  if (!handler) return Response.json(KEEPS_NO_FILES);

  const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;

  return Response.json((await handler(body as never)) ?? null);
}

export const urlOf = (route: string) => `#${route}`;

export const pageAt = (path: string) => `/playground/page#${path}`;

// The canvas hears of a write once it is done, as it does from a dev server.
// The notes are files too, beside the project.
watch(() => queueMicrotask(() => tell(FILES_CHANGED)));

export function events() {
  void warmDesign(project);

  return channel;
}
