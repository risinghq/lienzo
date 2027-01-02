import type { IncomingMessage, ServerResponse } from "node:http";
import type { Agents } from "../attend/runner.ts";
import { isRead } from "../commands/registry.ts";
import { fileIn, keepFile, LARGEST_FILE_MB } from "../media/files.ts";
import { keepImage, LARGEST_MB } from "../media/images.ts";
import { drawNote, expectNote, pictureFile } from "../media/pictures.ts";
import { warmDesign } from "../project/design.ts";
import { userName } from "../project/git.ts";
import { imageAt } from "../project/images.ts";
import { endRun } from "../project/notes.ts";
import { snapshot } from "../project/snapshot.ts";
import { PROBLEMS, type ProjectInfo, type Result } from "../protocol.ts";
import { refusalOf, vouchedFor, whoOf, type Caller, type Callers } from "./caller.ts";
import { streamTo } from "./canvases.ts";
import { bodyOf, bytesOf, content, json, listOf, queryOf, siteOf, status } from "./http.ts";
import { isSeen } from "./journal.ts";
import { presenceIn } from "./people.ts";
import type { Serving } from "./serving.ts";
import { isViewOf, visitorOf } from "./visitor.ts";

// One request to the API. `rest` is what follows the name of a route that ends
// in "/".
export type Ask = {
  request: IncomingMessage;
  response: ServerResponse;
  caller: Caller;
  rest: string;
};

// A route, and who may call it. It answers with nothing when it keeps the
// response open, as a stream of events does.
type Route = {
  method: "GET" | "POST";
  who: Callers;
  answer: (ask: Ask) => Promise<Response | undefined> | Response | undefined;
};

const NOT_READ =
  "an agent reads images, PDFs and text, such as a CSV; save a spreadsheet or a document as one of them";

// For what never changes at its address.
const KEPT = { "cache-control": "private, max-age=31536000, immutable" };

// An SVG opened by its address runs no script.
const ONLY_DRAWN = {
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
};

const HERE = ["localhost", "127.0.0.1", "[::1]"];

// The developer's name, for a browser on their own machine. One that came over
// the network or a tunnel is someone else's.
async function nameFor(request: IncomingMessage, root: string): Promise<string | undefined> {
  const isHere = HERE.includes(new URL(siteOf(request)).hostname);

  return isHere ? userName(root) : undefined;
}

const named = (name: string) => json({ ok: true, changed: [], data: { name } } satisfies Result);

const contentOr404 = (blob: Blob | undefined, headers?: Record<string, string>) =>
  blob ? content(blob, headers) : status(404);

export function routesOf(serving: Serving, client: string | null): Record<string, Route> {
  const { project, agents, past, looks, held, pictures, open, kept, present, queue } = serving;

  function listen({ request, response, caller }: Ask) {
    const canvas = queryOf(request).get("canvas") ?? "";
    // A viewer has no selection to ask for and no files to hear of.
    if (queryOf(request).has("viewer")) {
      present.join(canvas, streamTo(response));
      return undefined;
    }

    if (caller.agent !== undefined) {
      open.attend(response, caller.agent, siteOf(request));
      // The first snapshot reads every file of the project, which the first
      // note would wait for. One that fails is reported by that note.
      void snapshot(project.root).catch(() => {});
      return undefined;
    }

    open.connect(response, canvas);
    open.tell(canvas, PROBLEMS, kept.list());
    present.join(canvas, response);
    // A stylesheet that does not load is reported by the edit that needs it.
    if (project.tailwind) void warmDesign(project).catch(() => {});

    return undefined;
  }

  const stepBack = (way: "undo" | "redo") => async (ask: Ask) => {
    const { canvas } = await bodyOf(ask.request);

    return json(await queue(() => past[way](typeof canvas === "string" ? canvas : undefined)));
  };

  async function read({ request, caller }: Ask) {
    const calls = (await listOf(request, "calls")) as { name?: unknown; params?: unknown }[];

    // A list never holds an edit: a share asks its developer about a commit by
    // the name in the body of `run`, and does not look in here.
    const results = calls.map(({ name, params }) =>
      isRead(String(name))
        ? serving.runAs(caller, request, { name: String(name), params, ids: true })
        : { ok: false as const, reason: `${name} is not a command that only reads` },
    );

    return json(await Promise.all(results));
  }

  // Answers with the agents that can start, after `act`. One that could not
  // launch says what it lacks.
  async function withAgents(act?: (agents: Agents) => Promise<void>) {
    if (!agents) return json({ ok: false, reason: "this server starts no agents" });

    try {
      await act?.(agents);

      return json({ ok: true, changed: [], data: await agents.list() });
    } catch (error) {
      return json({ ok: false, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    project: {
      method: "GET",
      who: "anyone",
      answer() {
        const { name, classAttribute, tailwind } = project;

        return json({ name, classAttribute, tailwind, client } satisfies ProjectInfo);
      },
    },

    role: {
      method: "GET",
      who: "anyone",
      answer: async ({ request }) =>
        json({ role: "editor", name: await nameFor(request, project.root) }),
    },

    events: { method: "GET", who: "anyone", answer: listen },

    "picture/": {
      method: "GET",
      who: "anyone",
      async answer({ rest }) {
        const file = await pictureFile(project, rest);

        return contentOr404(file ? Bun.file(file) : undefined);
      },
    },

    "frame/": {
      method: "GET",
      who: "anyone",
      async answer({ rest, caller }) {
        const file = pictures.fileOf(whoOf(caller), rest);
        const isKept = file !== undefined && (await Bun.file(file).exists());

        // The canvas adds the picture's version to its address.
        return contentOr404(isKept ? Bun.file(file) : undefined, KEPT);
      },
    },

    "step/": {
      method: "GET",
      who: "anyone",
      answer({ rest, caller }) {
        const png = looks.pngOf(Number(rest), whoOf(caller));

        return contentOr404(png && new Blob([Buffer.from(png)], { type: "image/png" }), KEPT);
      },
    },

    "file/": {
      method: "GET",
      who: "anyone",
      answer: async ({ rest }) => contentOr404(await fileIn(project, decodeURIComponent(rest))),
    },

    "asset/": {
      method: "GET",
      who: "anyone",
      answer: async ({ rest }) =>
        contentOr404(await imageAt(project.root, decodeURIComponent(rest)), ONLY_DRAWN),
    },

    trace: {
      method: "GET",
      who: "anyone",
      answer: ({ request }) => json(kept.since(Number(queryOf(request).get("after") ?? 0))),
    },

    seen: {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const seen = await listOf(request, "what the canvas saw");
        if (!seen.every(isSeen)) return status(400, "the body is a list of what the canvas saw");
        for (const one of seen) kept.see(one);

        return status(204);
      },
    },

    "problems/clear": {
      method: "POST",
      who: "anyone",
      answer() {
        kept.clear();

        return status(204);
      },
    },

    "problems/report": {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const { words } = await bodyOf(request);
        if (typeof words !== "string") return status(400, "words is a string");
        kept.report(words);

        return status(204);
      },
    },

    person: {
      method: "POST",
      who: "anyone",
      async answer({ request, caller }) {
        const { canvas, ...said } = await bodyOf(request);
        present.say(String(canvas), { ...presenceIn(said), ...vouchedFor(caller) });

        return status(204);
      },
    },

    // A guest who may edit may also take an edit back: the history is shared.
    undo: { method: "POST", who: "anyone", answer: stepBack("undo") },
    redo: { method: "POST", who: "anyone", answer: stepBack("redo") },

    "canvas-step": {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const { canvas, before, after } = await bodyOf(request);
        if (typeof canvas !== "string" || typeof before !== "string" || typeof after !== "string") {
          return status(400, "canvas, before and after must be strings");
        }

        return json(await queue(async () => past.recordCanvas(canvas, before, after)));
      },
    },

    "frame-picture": {
      method: "POST",
      who: "anyone",
      async answer({ request, caller }) {
        const { frame } = await bodyOf(request);
        const params = { frame: String(frame) };
        const result = await serving.runAs(caller, request, { name: "frame.screenshot", params });
        if (!result.ok) return json(result);

        return content(Bun.file((result.data as { file: string }).file));
      },
    },

    pictures: {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const { canvas, views, storage } = await bodyOf(request);
        const visitor = visitorOf(request, storage);
        const isWanted = (view: unknown) => isViewOf(visitor.site, view);
        if (typeof canvas !== "string" || !Array.isArray(views) || !views.every(isWanted)) {
          return status(400, "canvas is a string and views a list of pages at a size");
        }

        // Its stream is not open, so it would not hear of a picture, and nothing
        // would end the drawing.
        return json(open.isOpen(canvas) ? await pictures.show(canvas, visitor, views) : []);
      },
    },

    "step-picture": {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const { view, storage } = await bodyOf(request);
        const visitor = visitorOf(request, storage);
        if (!isViewOf(visitor.site, view)) return status(400, "view is a page at a size");
        looks.want(visitor, view);

        return status(204);
      },
    },

    agents: { method: "POST", who: "developer", answer: () => withAgents() },

    "agents/start": {
      method: "POST",
      who: "developer",
      async answer({ request }) {
        const { name } = await bodyOf(request);

        return withAgents((known) => known.start(String(name)));
      },
    },

    "agents/stop": {
      method: "POST",
      who: "developer",
      answer: () => withAgents((known) => known.stop()),
    },

    image: {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const bytes = await bytesOf(request, LARGEST_MB * 1024 * 1024);
        if (!bytes) return status(413, `the image is larger than ${LARGEST_MB} MB`);
        const name = await queue(() => keepImage(project, bytes));

        return name ? named(name) : status(415, "the image is not a PNG, JPEG, GIF or WebP");
      },
    },

    file: {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const called = queryOf(request).get("name") ?? "";
        const bytes = await bytesOf(request, LARGEST_FILE_MB * 1024 * 1024);
        if (!bytes) return status(413, `it is larger than ${LARGEST_FILE_MB} MB`);
        const name = await queue(() => keepFile(project, called, bytes));

        return name ? named(name) : status(415, NOT_READ);
      },
    },

    // Whichever canvas is open answers, a guest's too.
    answer: {
      method: "POST",
      who: "anyone",
      async answer({ request }) {
        const { id, result } = await bodyOf(request);
        open.answer(String(id), result as Result);

        return status(204);
      },
    },

    working: {
      method: "POST",
      who: "developer's agent",
      async answer({ request, caller }) {
        const { note, doing } = await bodyOf(request);
        open.works({ note: Number(note), agent: caller.agent!, doing: String(doing ?? "") });
        if (!doing) await queue(() => endRun(project, Number(note)));

        return status(204);
      },
    },

    hold: {
      method: "POST",
      who: "note's agent",
      async answer({ request, caller }) {
        const wanted = await listOf(request, "files");

        return json({ held: await held.wait(caller.note!, wanted.map(String)) });
      },
    },

    expect: {
      method: "POST",
      who: "developer or agent",
      async answer({ request }) {
        const { path, width, height } = await bodyOf(request);
        const site = open.siteOfAgent();
        const page = { path: String(path), width: Number(width), height: Number(height) };
        if (site) expectNote({ ...project, site }, page);

        return status(204);
      },
    },

    draw: {
      method: "POST",
      who: "developer's agent",
      async answer({ request }) {
        const { note, when } = await bodyOf(request);
        if (when !== "before" && when !== "after") return status(400);
        const shown = { ...project, site: siteOf(request) };

        return json({ file: (await drawNote(shown, Number(note), when, queue)) ?? null });
      },
    },

    run: {
      method: "POST",
      who: "anyone",
      async answer({ request, caller }) {
        const { name, params, ids } = await bodyOf(request);
        const asked = { name: String(name), params, ids: ids === true };

        return json(await serving.runAs(caller, request, asked));
      },
    },

    read: { method: "POST", who: "anyone", answer: read },
  };
}

const isGet = (method: string | undefined) => method === "GET" || method === "HEAD";

// The answer to a request for `path`, which follows the API's address.
export async function answerTo(
  routes: Record<string, Route>,
  path: string,
  ask: Omit<Ask, "rest">,
): Promise<Response | undefined> {
  const folder = path.slice(0, path.indexOf("/") + 1);
  const name = Object.hasOwn(routes, path) ? path : folder;
  const route = Object.hasOwn(routes, name) ? routes[name] : undefined;
  if (!route) return status(404);

  const { method } = ask.request;
  if (route.method === "GET" ? !isGet(method) : method !== "POST") return status(405);

  const refusal = refusalOf(route.who, ask.caller);
  if (refusal) return json({ ok: false, reason: refusal } satisfies Result, 403);

  return route.answer({ ...ask, rest: path.slice(name.length) });
}
