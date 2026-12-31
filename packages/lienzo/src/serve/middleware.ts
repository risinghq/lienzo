import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Agents } from "../attend/runner.ts";
import {
  accountOf,
  agentOf,
  clientOf,
  editOf,
  isGuest,
  noteOf,
  vouchedFor,
} from "../client/agent.ts";
import { isBeside, isRead, run, titleOf } from "../commands/registry.ts";
import { fileIn, keepFile, LARGEST_FILE_MB } from "../media/files.ts";
import { imageIn, keepImage, LARGEST_MB } from "../media/images.ts";
import { drawNote, expectNote, pictureFile } from "../media/pictures.ts";
import { userName } from "../project/git.ts";
import { history } from "../project/history.ts";
import { holds } from "../project/holds.ts";
import { imageAt } from "../project/images.ts";
import { logFile } from "../project/log-file.ts";
import { endRun } from "../project/notes.ts";
import { warmDesign } from "../project/design.ts";
import type { Change, Project } from "../project/project.ts";
import { serial } from "../project/serial.ts";
import { snapshot } from "../project/snapshot.ts";
import { flow as flowShape } from "../step.ts";
import { bridgeScript } from "../bridge/script.ts";
import {
  AGENT_EDITED,
  API,
  BASE,
  BRIDGE,
  DATA_KINDS,
  HISTORY_CHANGED,
  MCP,
  PICTURE_DRAWN,
  PICTURES_REFUSED,
  PROBLEMS,
  type PageView,
  type ProjectInfo,
  type Result,
} from "../protocol.ts";
import { canvases, streamTo } from "./canvases.ts";
import { SCHEME } from "./env.ts";
import { framePictures, type Visitor } from "./frame-pictures.ts";
import { isSeen, journal } from "./journal.ts";
import { people, presenceIn } from "./people.ts";
import { serveHttp } from "./mcp.ts";
import { sources } from "./sources.ts";
import { stepPictures } from "./step-pictures.ts";

const SHELL = path.resolve(import.meta.dir, "../../dist/shell");

type Called = { name?: unknown; params?: unknown };

const NOT_READ =
  "an agent reads images, PDFs and text, such as a CSV; save a spreadsheet or a document as one of them";

class BadBody extends Error {}

// Reads a body larger than `limit` to its end all the same: the one who sends it
// hears no answer before that.
async function bytesOf(request: IncomingMessage, limit = Infinity): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }

  return size <= limit ? Buffer.concat(chunks) : undefined;
}

async function jsonOf(request: IncomingMessage): Promise<unknown> {
  const text = String(await bytesOf(request));

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new BadBody("the body is not JSON");
  }
}

async function bodyOf(request: IncomingMessage): Promise<Record<string, unknown>> {
  const body = await jsonOf(request);
  if (typeof body !== "object" || body === null) throw new BadBody("the body is not an object");

  return body as Record<string, unknown>;
}

function sendJson(response: ServerResponse, value: unknown) {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(value));
}

function sendStatus(response: ServerResponse, status: number, text = "") {
  response.statusCode = status;
  response.end(text);
}

function siteOf(request: IncomingMessage) {
  const isEncrypted = "encrypted" in request.socket && request.socket.encrypted === true;
  const scheme = isEncrypted || request.headers[SCHEME] === "https" ? "https" : "http";

  return `${scheme}://${request.headers.host}/`;
}

const HERE = ["localhost", "127.0.0.1", "[::1]"];

// The developer's name, for a browser on their own machine. One that came over
// the network or a tunnel is someone else's.
async function nameFor(request: IncomingMessage, root: string): Promise<string | undefined> {
  const isHere = HERE.includes(new URL(siteOf(request)).hostname);

  return isHere ? userName(root) : undefined;
}

const queryOf = (request: IncomingMessage) =>
  new URL(request.url!, "http://localhost").searchParams;

// A guest's pages are drawn signed out: the browser that draws them runs on the
// developer's machine.
function visitorOf(request: IncomingMessage, storage: unknown): Visitor {
  const site = siteOf(request);
  const who = whoOf(request);
  if (who === "guest") return { who, site, signedIn: { cookies: "", storage: {} } };

  const kept = Object.entries(storage ?? {}).filter(([, value]) => typeof value === "string");
  const signedIn = { cookies: request.headers.cookie ?? "", storage: Object.fromEntries(kept) };

  return { who, site, signedIn };
}

const whoOf = (request: IncomingMessage) => (isGuest(request) ? "guest" : "developer");

// The largest side a frame can have.
const LARGEST_SIDE = 8_000;

const isSide = (side: unknown) => Number.isInteger(side) && Number(side) > 0;

// Whether it is a page of the site, at a size a frame can have.
function isViewOf(site: string, view: unknown): view is PageView {
  const { path, width, height, data, flow } = (view ?? {}) as Partial<PageView>;
  if (typeof path !== "string" || !isSide(width) || !isSide(height)) return false;
  if (width! > LARGEST_SIDE || height! > LARGEST_SIDE) return false;
  if (data && !(DATA_KINDS.includes(data.as) && Array.isArray(data.of))) return false;
  if (flow && !flowShape.safeParse(flow).success) return false;

  return URL.parse(path, site)?.origin === new URL(site).origin;
}

// Whether a page of another site sent the request. A browser lets any page post
// to a dev server on localhost, and a command writes source or starts an agent.
// It leaves out `sec-fetch-site` on plain http away from localhost, and a proxy
// in front of a hosted canvas changes the host, so each check covers the other.
function isForeign({ headers }: IncomingMessage): boolean {
  const from = headers["sec-fetch-site"];
  if (from !== undefined) return from !== "same-origin" && from !== "none";

  return headers.origin !== undefined && !headers.origin.endsWith(`://${headers.host}`);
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

// What a person added, or lienzo drew. The browser must not guess that it is a
// page.
const ONLY_DRAWN = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

async function sendContent(response: ServerResponse, content: Blob) {
  response.setHeader("content-type", content.type);
  response.setHeader("x-content-type-options", "nosniff");
  response.end(Buffer.from(await content.arrayBuffer()));
}

async function sendBridge(response: ServerResponse) {
  response.setHeader("content-type", "text/javascript");
  response.end(await bridgeScript());
}

// Serves the canvas and its API under /__lienzo/ on the project's dev server,
// so the canvas shares an origin with the pages it frames and can reach them.
// Who sent a command. `agent` is the agent's name, and undefined for a person.
// `ids` asks for elements by id: the canvas does, a person's terminal does not.
type Caller = { agent?: string; ids?: boolean };

// `written` hears each file lienzo writes, by absolute path. `agents` are the
// ones a person can start from the canvas.
export function middleware(
  project: Project,
  client: string | null,
  { written, agents }: { written?: (file: string) => void; agents?: Agents } = {},
) {
  const log = logFile<PageView>(project.root);
  const past = history(project, log, { written, grew: () => open.tellAll(HISTORY_CHANGED) });
  const looks = stepPictures(log, {
    newest: past.newest,
    drawn: () => open.tellAll(HISTORY_CHANGED),
  });
  const held = holds();
  const pictures = framePictures(project.root, {
    drawn: (canvas, picture) => open.tell(canvas, PICTURE_DRAWN, picture),
    refused: (canvas) => open.tell(canvas, PICTURES_REFUSED, null),
  });
  const open = canvases(held, pictures.leave);
  const kept = journal((problems) => open.tellAll(PROBLEMS, problems));
  const present = people();
  const files = sources(open.changed);
  const served: Project = {
    ...project,
    holds: held,
    follow: files.follow,
    ask: open.ask,
    session: past.session,
    problems: kept.list,
  };

  // An edit reads a file, then writes it, and undo checks the file against
  // its record before it writes. Interleaved, two edits lose one and two
  // undos clear the history, so commands and undo/redo run one at a time.
  // `answer` stays outside: a queued command can be waiting on it.
  const queue = serial();

  async function runAs(
    { agent, ids }: Caller,
    request: IncomingMessage,
    name: string,
    params: unknown,
  ): Promise<Result> {
    const by = agent === undefined ? "human" : "agent";
    const note = noteOf(request);
    const given = (params ?? {}) as Record<string, string>;
    const made: Change[] = [];
    let refused: string[] | undefined;

    function claim(wanted: string[]) {
      if (note === undefined) return;
      const holder = held.claim(note, wanted);
      if (holder === undefined) return;

      refused = wanted;
      throw new Error(
        `the agent on note ${holder} is changing ${wanted.join(", ")}; do the rest first, then call this again`,
      );
    }

    const recording: Project = {
      ...served,
      site: siteOf(request),
      by,
      agent,
      ids,
      guest: isGuest(request),
      account: accountOf(request),
      pictured: () => looks.viewsFor(whoOf(request)),
      claim,
      record(changes) {
        made.push(...changes);
        past.record(changes, by, { title: titleOf(name, given), agent });
      },
    };
    const task = async () => {
      const from = performance.now();
      const result = await run(recording, name, given);
      kept.ran(name, performance.now() - from, {
        reads: isRead(name) || isBeside(name),
        refused: result.ok ? undefined : result.reason,
      });
      if (agent !== undefined && made.length > 0) {
        open.tellAll(AGENT_EDITED, editOf(project, agent, given, made));
      }

      return result;
    };

    if (isBeside(name)) return task();

    // The wait is outside the queue, which the holder needs to finish. The
    // command then runs afresh, on what the holder left.
    const result = await queue(task);
    if (note === undefined || !refused || made.length > 0) return result;

    return (await held.wait(note, refused)) ? queue(task) : result;
  }

  // A list never holds an edit: a share asks its developer about a commit by
  // the name in the body of `run`, and does not look in here.
  function readAll(request: IncomingMessage, calls: Called[]): Promise<Result[]> {
    return Promise.all(
      calls.map(({ name, params }) =>
        isRead(String(name))
          ? runAs({ ids: true }, request, String(name), params)
          : { ok: false as const, reason: `${name} is not a command that only reads` },
      ),
    );
  }

  // An agent runs on the developer's machine and account, so only the developer
  // starts one, not a guest and not another agent.
  async function askAgents(route: string, request: IncomingMessage): Promise<Result> {
    if (!agents || isGuest(request) || agentOf(request) !== undefined) {
      return { ok: false, reason: "only the person who runs lienzo can start an agent" };
    }

    try {
      if (route === "agents/start") await agents.start(String((await bodyOf(request)).name));
      if (route === "agents/stop") await agents.stop();

      return { ok: true, changed: [], data: await agents.list() };
    } catch (error) {
      if (error instanceof BadBody) throw error;
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  async function api(route: string, request: IncomingMessage, response: ServerResponse) {
    if (route === "project") {
      const { name, classAttribute, tailwind } = project;
      const info: ProjectInfo = { name, classAttribute, tailwind, client };

      return sendJson(response, info);
    }

    if (route === "role") {
      return sendJson(response, { role: "editor", name: await nameFor(request, project.root) });
    }

    if (route === "events") {
      const canvas = queryOf(request).get("canvas") ?? "";
      // A viewer has no selection to ask for and no files to hear of.
      if (queryOf(request).has("viewer")) return present.join(canvas, streamTo(response));

      const agent = agentOf(request);
      if (agent !== undefined) {
        open.attend(response, agent, siteOf(request));
        // The first snapshot reads every file of the project, which the first
        // note would wait for. One that fails is reported by that note.
        void snapshot(project.root).catch(() => {});
        return;
      }
      open.connect(response, canvas);
      open.tell(canvas, PROBLEMS, kept.list());
      present.join(canvas, response);
      // A stylesheet that does not load is reported by the edit that needs it.
      if (project.tailwind) void warmDesign(project).catch(() => {});
      return;
    }

    if (route.startsWith("picture/")) {
      const file = await pictureFile(project, route.slice("picture/".length));
      if (!file) return sendStatus(response, 404);

      return sendContent(response, Bun.file(file));
    }

    if (route.startsWith("frame/")) {
      const file = pictures.fileOf(whoOf(request), route.slice("frame/".length));
      if (!file || !(await Bun.file(file).exists())) return sendStatus(response, 404);
      // The canvas adds the picture's version to its address.
      response.setHeader("cache-control", "private, max-age=31536000, immutable");

      return sendContent(response, Bun.file(file));
    }

    if (route.startsWith("step/")) {
      const png = looks.pngOf(Number(route.slice("step/".length)), whoOf(request));
      if (!png) return sendStatus(response, 404);
      response.setHeader("cache-control", "private, max-age=31536000, immutable");

      return sendContent(response, new Blob([Buffer.from(png)], { type: "image/png" }));
    }

    if (route.startsWith("file/")) {
      const file = await fileIn(project, decodeURIComponent(route.slice("file/".length)));

      return file ? sendContent(response, file) : sendStatus(response, 404);
    }

    if (route.startsWith("asset/")) {
      const file = decodeURIComponent(route.slice("asset/".length));
      const image = await imageAt(project.root, file);
      if (!image) return sendStatus(response, 404);
      // An SVG opened by its address runs no script.
      response.setHeader("content-security-policy", ONLY_DRAWN);

      return sendContent(response, image);
    }

    if (route === "trace") {
      return sendJson(response, kept.since(Number(queryOf(request).get("after") ?? 0)));
    }

    if (request.method !== "POST") return sendStatus(response, 405);

    if (route === "seen") {
      const seen = await jsonOf(request);
      if (!Array.isArray(seen) || !seen.every(isSeen)) {
        return sendStatus(response, 400, "the body is a list of what the canvas saw");
      }
      for (const one of seen) kept.see(one);

      return sendStatus(response, 204);
    }

    if (route === "problems/clear") {
      kept.clear();
      return sendStatus(response, 204);
    }

    if (route === "problems/report") {
      const { words } = await bodyOf(request);
      if (typeof words !== "string") return sendStatus(response, 400, "words is a string");
      kept.report(words);

      return sendStatus(response, 204);
    }

    if (route === "person") {
      const { canvas, ...said } = await bodyOf(request);
      present.say(String(canvas), { ...presenceIn(said), ...vouchedFor(request) });
      return sendStatus(response, 204);
    }

    if (route === "undo" || route === "redo") {
      const { canvas } = await bodyOf(request);
      return sendJson(
        response,
        await queue(() => past[route](typeof canvas === "string" ? canvas : undefined)),
      );
    }

    if (route === "canvas-step") {
      const { canvas, before, after } = await bodyOf(request);
      if (typeof canvas !== "string" || typeof before !== "string" || typeof after !== "string") {
        return sendStatus(response, 400, "canvas, before and after must be strings");
      }
      return sendJson(response, await queue(async () => past.recordCanvas(canvas, before, after)));
    }

    if (route === "frame-picture") {
      const { frame } = await bodyOf(request);
      const result = await runAs({ agent: agentOf(request) }, request, "frame.screenshot", {
        frame: String(frame),
      });
      if (!result.ok) return sendJson(response, result);
      const { file } = result.data as { file: string };
      return sendContent(response, Bun.file(file));
    }

    if (route === "pictures") {
      const { canvas, views, storage } = await bodyOf(request);
      const visitor = visitorOf(request, storage);
      const isWanted = (view: unknown) => isViewOf(visitor.site, view);
      if (typeof canvas !== "string" || !Array.isArray(views) || !views.every(isWanted)) {
        return sendStatus(response, 400, "canvas is a string and views a list of pages at a size");
      }
      // Its stream is not open, so it would not hear of a picture, and nothing
      // would end the drawing.
      if (!open.isOpen(canvas)) return sendJson(response, []);

      return sendJson(response, await pictures.show(canvas, visitor, views));
    }

    if (route === "step-picture") {
      const { view, storage } = await bodyOf(request);
      const visitor = visitorOf(request, storage);
      if (!isViewOf(visitor.site, view)) {
        return sendStatus(response, 400, "view is a page at a size");
      }
      looks.want(visitor, view);

      return sendStatus(response, 204);
    }

    if (route === "agents" || route === "agents/start" || route === "agents/stop") {
      return sendJson(response, await askAgents(route, request));
    }

    if (route === "image") {
      const bytes = await bytesOf(request, LARGEST_MB * 1024 * 1024);
      if (!bytes) return sendStatus(response, 413, `the image is larger than ${LARGEST_MB} MB`);
      const name = await queue(() => keepImage(project, bytes));
      if (!name) return sendStatus(response, 415, "the image is not a PNG, JPEG, GIF or WebP");

      return sendJson(response, { ok: true, changed: [], data: { name } } satisfies Result);
    }

    if (route === "file") {
      const called = queryOf(request).get("name") ?? "";
      const bytes = await bytesOf(request, LARGEST_FILE_MB * 1024 * 1024);
      if (!bytes) return sendStatus(response, 413, `it is larger than ${LARGEST_FILE_MB} MB`);
      const name = await queue(() => keepFile(project, called, bytes));
      if (!name) return sendStatus(response, 415, NOT_READ);

      return sendJson(response, { ok: true, changed: [], data: { name } } satisfies Result);
    }

    if (route === "answer") {
      const { id, result } = await bodyOf(request);
      open.answer(String(id), result as Result);
      return sendStatus(response, 204);
    }

    if (route === "working") {
      const agent = agentOf(request);
      if (agent === undefined || isGuest(request)) return sendStatus(response, 403);

      const { note, doing } = await bodyOf(request);
      open.works({ note: Number(note), agent, doing: String(doing ?? "") });
      if (!doing) await queue(() => endRun(served, Number(note)));
      return sendStatus(response, 204);
    }

    if (route === "hold") {
      const note = noteOf(request);
      if (note === undefined) return sendStatus(response, 403);
      const wanted = await jsonOf(request);
      if (!Array.isArray(wanted)) return sendStatus(response, 400, "the body is a list of files");

      return sendJson(response, { held: await held.wait(note, wanted.map(String)) });
    }

    if (route === "expect") {
      if (isGuest(request)) return sendStatus(response, 403);

      const { path, width, height } = await bodyOf(request);
      const site = open.siteOfAgent();
      const page = { path: String(path), width: Number(width), height: Number(height) };
      if (site) expectNote({ ...served, site }, page);
      return sendStatus(response, 204);
    }

    if (route === "draw") {
      if (agentOf(request) === undefined || isGuest(request)) return sendStatus(response, 403);

      const { note, when } = await bodyOf(request);
      if (when !== "before" && when !== "after") return sendStatus(response, 400);
      const file = await drawNote({ ...served, site: siteOf(request) }, Number(note), when, queue);

      return sendJson(response, { file: file ?? null });
    }

    if (route === "run") {
      const { name, params, ids } = await bodyOf(request);
      const caller = { agent: agentOf(request), ids: ids === true };

      return sendJson(response, await runAs(caller, request, String(name), params));
    }

    if (route === "read") {
      const calls = await jsonOf(request);
      if (!Array.isArray(calls)) return sendStatus(response, 400, "the body is a list of calls");

      return sendJson(response, await readAll(request, calls as Called[]));
    }

    return sendStatus(response, 404);
  }

  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const url = (request.url ?? "").split("?")[0]!;

    if (!url.startsWith(BASE)) return next();
    if (url === BRIDGE) return void sendBridge(response);
    if ((url === MCP || url.startsWith(API)) && isForeign(request)) {
      return sendStatus(response, 403, "another site's page cannot run commands here");
    }
    if (url === MCP) {
      const agent = clientOf(request);

      return void serveHttp(
        {
          run: (name, params) => runAs({ agent }, request, name, params),
          image: (name) => imageIn(project, name),
          file: (name) => fileIn(project, name),
        },
        request,
        response,
      );
    }
    if (!url.startsWith(API)) return sendShell(response, url.slice(BASE.length));

    return api(url.slice(API.length), request, response).catch((error: unknown) => {
      const text = error instanceof Error ? error.message : String(error);
      sendStatus(response, error instanceof BadBody ? 400 : 500, text);
    });
  };
}
