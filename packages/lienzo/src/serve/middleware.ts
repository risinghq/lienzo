import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { isRead, run } from "../commands/registry.ts";
import { history } from "../project/history.ts";
import { warmDesign } from "../project/design.ts";
import type { Actor, Project } from "../project/project.ts";
import { bridgeScript } from "../bridge/script.ts";
import {
  ACTOR,
  API,
  BASE,
  BRIDGE,
  MCP,
  OVERRIDES,
  type ProjectInfo,
  type Result,
} from "../protocol.ts";
import { OVERRIDES_FILE } from "../source/overrides.ts";
import { canvases } from "./canvases.ts";
import { serveHttp } from "./mcp.ts";
import { sources } from "./sources.ts";

const SHELL = path.resolve(import.meta.dir, "../../dist/shell");

type Called = { name?: unknown; params?: unknown };

async function jsonOf(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString();

  return text ? JSON.parse(text) : {};
}

const bodyOf = async (request: IncomingMessage) =>
  (await jsonOf(request)) as Record<string, unknown>;

function sendJson(response: ServerResponse, value: unknown) {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(value));
}

function sendStatus(response: ServerResponse, status: number, text = "") {
  response.statusCode = status;
  response.end(text);
}

function siteOf(request: IncomingMessage) {
  const encrypted = "encrypted" in request.socket && request.socket.encrypted === true;

  return `${encrypted ? "https" : "http"}://${request.headers.host}/`;
}

async function sendShell(response: ServerResponse, relative: string) {
  const wanted = path.join(SHELL, relative);
  const inside = !path.relative(SHELL, wanted).startsWith("..");
  const found = inside && relative !== "" && (await Bun.file(wanted).exists());

  // The shell is one page, so an unknown path gets it.
  const served = Bun.file(found ? wanted : path.join(SHELL, "index.html"));

  if (!(await served.exists())) {
    return sendStatus(response, 503, "The canvas is not built. Run `bun run build` in lienzo.");
  }

  response.setHeader("content-type", served.type);
  response.end(Buffer.from(await served.arrayBuffer()));
}

async function sendBridge(response: ServerResponse) {
  response.setHeader("content-type", "text/javascript");
  response.end(await bridgeScript());
}

async function sendOverrides(project: Project, response: ServerResponse) {
  const file = Bun.file(path.join(project.root, OVERRIDES_FILE));

  response.setHeader("content-type", "text/css");
  response.setHeader("cache-control", "no-store");
  response.end((await file.exists()) ? await file.text() : "");
}

// Runs each task after the one before it settles, failed or not.
function serial() {
  let last: Promise<unknown> = Promise.resolve();

  return <T>(task: () => Promise<T>): Promise<T> => {
    const next = last.then(task, task);
    last = next.catch(() => {});
    return next;
  };
}

// Serves the canvas and its API under /__lienzo/ on the project's dev server,
// so the canvas shares an origin with the pages it frames and can reach them.
// `written` hears each file lienzo writes, by absolute path.
export function middleware(
  project: Project,
  client: string | null,
  written?: (file: string) => void,
) {
  const past = history(project, written);
  const open = canvases();
  const files = sources(open.changed);
  // Commands run one at a time, so the actor of the command running is the
  // actor of each edit it records.
  let actor: Actor = "human";
  const recording: Project = {
    ...project,
    record: (changes, moved) => past.record(changes, moved, actor),
    follow: files.follow,
    ask: open.ask,
    session: past.session,
  };
  // An edit reads a file, then writes it, and undo checks the file against
  // its record before it writes. Interleaved, two edits lose one and two
  // undos clear the history, so commands and undo/redo run one at a time.
  // `answer` stays outside: a queued command can be waiting on it.
  const queue = serial();

  function runAs(by: Actor, site: string, name: string, params: unknown): Promise<Result> {
    return queue(() => {
      actor = by;

      return run({ ...recording, site }, name, (params ?? {}) as Record<string, string>);
    });
  }

  // A list never holds an edit: a share asks its developer about a commit by
  // the name in the body of `run`, and does not look in here.
  function readAll(site: string, calls: Called[]): Promise<Result[]> {
    return Promise.all(
      calls.map(({ name, params }) =>
        isRead(String(name))
          ? runAs("human", site, String(name), params)
          : { ok: false as const, reason: `${name} is not a command that only reads` },
      ),
    );
  }

  async function api(route: string, request: IncomingMessage, response: ServerResponse) {
    if (route === "project") {
      const { name, classAttribute, tailwind } = project;
      const info: ProjectInfo = { name, classAttribute, tailwind, client };

      return sendJson(response, info);
    }

    if (route === "events") {
      open.connect(response);
      // A stylesheet that does not load is reported by the edit that needs it.
      if (project.tailwind) void warmDesign(project).catch(() => {});
      return;
    }

    if (request.method !== "POST") return sendStatus(response, 405);

    if (route === "undo") return sendJson(response, await queue(past.undo));
    if (route === "redo") return sendJson(response, await queue(past.redo));

    if (route === "answer") {
      const { id, result } = await bodyOf(request);
      open.answer(String(id), result as Result);
      return sendStatus(response, 204);
    }

    if (route === "run") {
      const { name, params } = await bodyOf(request);
      const by = request.headers[ACTOR] === "agent" ? "agent" : "human";

      return sendJson(response, await runAs(by, siteOf(request), String(name), params));
    }

    if (route === "read") {
      const calls = await jsonOf(request);
      if (!Array.isArray(calls)) return sendStatus(response, 400, "the body is a list of calls");

      return sendJson(response, await readAll(siteOf(request), calls as Called[]));
    }

    return sendStatus(response, 404);
  }

  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const url = (request.url ?? "").split("?")[0]!;

    if (!url.startsWith(BASE)) return next();
    if (url === BRIDGE) return void sendBridge(response);
    if (url === OVERRIDES) return void sendOverrides(project, response);
    if (url === MCP) {
      const site = siteOf(request);

      return void serveHttp(
        (name, params) => runAs("agent", site, name, params),
        request,
        response,
      );
    }
    if (!url.startsWith(API)) return sendShell(response, url.slice(BASE.length));

    return api(url.slice(API.length), request, response);
  };
}
